export const IS_CHROMIUM = Boolean(
  import.meta.env.CHROME || import.meta.env.EDGE || import.meta.env.OPERA,
)
