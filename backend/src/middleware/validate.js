/** Validate req.body with zod. Sensitive-data hits answer 422 (spec); everything else 400. */
export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (result.success) {
      req.valid = result.data;
      return next();
    }
    const issues = result.error.issues;
    const sensitive = issues.find((i) => i.params?.sensitive);
    const first = sensitive || issues[0];
    const errors = {};
    for (const i of issues) (errors[i.path.join('.') || '_'] ||= []).push(i.message);
    return res.status(sensitive ? 422 : 400).json({ message: first.message, errors });
  };
}
