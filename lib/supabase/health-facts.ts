import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";

/** Read-only facts about the database and storage, for the two-day checks. */

export interface SchemaFacts {
  /** Applied migration versions. */
  migrations: string[];
  tablesWithoutRls: string[];
  /** `role:table` for every write grant to `anon` or `authenticated`. */
  writeGrants: string[];
}

export interface BucketFacts {
  id: string;
  public: boolean;
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new Error("getSchemaFacts failed: unexpected response");
  }
  return value.map(String);
}

export async function getSchemaFacts(): Promise<SchemaFacts> {
  const { data, error } = await supabaseAdmin().rpc("health_schema_facts");
  if (error) throw new Error(`getSchemaFacts failed: ${error.message}`);
  const facts = (data ?? {}) as Record<string, unknown>;
  return {
    migrations: strings(facts.migrations),
    tablesWithoutRls: strings(facts.tables_without_rls),
    writeGrants: strings(facts.write_grants),
  };
}

export async function listStorageBuckets(): Promise<BucketFacts[]> {
  const { data, error } = await supabaseAdmin().storage.listBuckets();
  if (error) throw new Error(`listStorageBuckets failed: ${error.message}`);
  return (data ?? []).map((bucket) => ({
    id: bucket.id,
    public: bucket.public,
  }));
}
