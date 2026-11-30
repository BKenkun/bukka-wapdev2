export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureDbSchemaSynced } = await import("@/lib/db-schema-sync")
    void ensureDbSchemaSynced()
  }
}
