import postgres from "npm:postgres@3.4.4";

const MODEL = "gemini-embedding-001";
const DIMENSIONS = 768;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function constantTimeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function createGeminiEmbedding(text: string, apiKey: string): Promise<number[]> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:embedContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        taskType: "SEMANTIC_SIMILARITY",
        content: { parts: [{ text: text.slice(0, 12000) }] },
        output_dimensionality: DIMENSIONS,
      }),
    },
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Gemini API returned ${response.status}: ${JSON.stringify(payload).slice(0, 250)}`);
  const values = payload.embedding?.values;
  if (!Array.isArray(values) || values.length !== DIMENSIONS) {
    throw new Error(`Gemini returned ${values?.length ?? 0} dimensions; expected ${DIMENSIONS}`);
  }
  // gemini-embedding-001 requires manual normalization for reduced dimensions.
  const norm = Math.sqrt(values.reduce((sum: number, value: number) => sum + value * value, 0));
  if (!Number.isFinite(norm) || norm === 0) throw new Error("Gemini returned an invalid embedding");
  return values.map((value: number) => value / norm);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const databaseUrl = Deno.env.get("SUPABASE_DB_URL");
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!databaseUrl || !geminiKey) {
    return json({ error: "Missing SUPABASE_DB_URL or GEMINI_API_KEY Edge Function secret" }, 500);
  }

  const sql = postgres(databaseUrl, { max: 1, prepare: false, idle_timeout: 5 });
  try {
    const [vaultSecret] = await sql`select decrypted_secret as secret from vault.decrypted_secrets where name='cron_secret'`;
    if (!vaultSecret || !constantTimeEqual(req.headers.get("x-cron-secret") ?? "", vaultSecret.secret)) {
      return json({ error: "unauthorized" }, 401);
    }

    const messages = await sql`select msg_id, read_ct, message from pgmq.read('item_matching', 120, 5)`;
    let completed = 0, retried = 0, deadLettered = 0;
    for (const row of messages) {
      let message: any;
      try {
        message = typeof row.message === "string" ? JSON.parse(row.message) : row.message;
        const { kind, id } = message ?? {};
        if (!["lost", "found"].includes(kind) || typeof id !== "string" || !id) {
          throw new Error("Invalid item matching message");
        }

        let item: any;
        if (kind === "lost") {
          [item] = await sql`select name, brand, description, status from public."LostItem" where id=${id}`;
        } else {
          [item] = await sql`select name, brand, public_description as description, status from public."FoundItem" where id=${id}`;
        }
        if (!item || item.status !== "ACTIVE") {
          await sql`select pgmq.delete('item_matching', ${row.msg_id}::bigint)`;
          completed++;
          continue;
        }

        const text = [item.name, item.brand, item.description].filter(Boolean).join(". ");
        const vector = await createGeminiEmbedding(text, geminiKey);
        const vectorText = `[${vector.join(",")}]`;
        if (kind === "lost") {
          await sql`update public."LostItem" set embedding=${vectorText}::vector where id=${id}`;
        } else {
          await sql`update public."FoundItem" set embedding=${vectorText}::vector where id=${id}`;
        }
        const [matchResult] = await sql`select public.recalculate_item_matches(${kind}, ${id}) as result`;
        await sql`select pgmq.delete('item_matching', ${row.msg_id}::bigint)`;
        await sql`insert into public."AuditLog"(action, entity_type, entity_id, new_value)
          values ('JOB_RUN','ItemMatching',${id},${sql.json({ kind, result: matchResult?.result ?? {} })})`;
        completed++;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        if (Number(row.read_ct) >= 3) {
          await sql`select pgmq.send('item_matching_dlq', ${sql.json(message ?? row.message)}::jsonb)`;
          await sql`select pgmq.delete('item_matching', ${row.msg_id}::bigint)`;
          await sql`insert into public."AuditLog"(action, entity_type, entity_id, new_value)
            values ('JOB_FAILED','ItemMatching',${String(message?.id ?? "unknown")},
              ${sql.json({ error: reason, msg_id: String(row.msg_id), attempts: Number(row.read_ct) })})`;
          deadLettered++;
        } else {
          await sql`select pgmq.set_vt('item_matching', ${row.msg_id}::bigint, ${5 * 2 ** Math.max(0, Number(row.read_ct) - 1)}::int)`;
          retried++;
        }
      }
    }
    return json({ messages: messages.length, completed, retried, deadLettered });
  } catch (error) {
    console.error("matching-worker failed:", error);
    return json({ error: "internal error" }, 500);
  } finally {
    await sql.end({ timeout: 5 });
  }
});
