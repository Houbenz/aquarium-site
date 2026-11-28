/**
 * Resolver hooks so Node can run the bundler-style (extensionless) relative
 * imports used across src/. Paired with ts-resolve.mjs.
 */
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context)
  } catch (err) {
    if (specifier.startsWith('.') && err?.code === 'ERR_MODULE_NOT_FOUND') {
      return nextResolve(`${specifier}.ts`, context)
    }
    throw err
  }
}
