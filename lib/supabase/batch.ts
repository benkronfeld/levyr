/**
 * Batched reads for large `in (...)` id sets. PostgREST caps a URL and a page,
 * so ids are sent in batches and every batch is paged until it is exhausted.
 */

const IN_BATCH_SIZE = 100;
const PAGE_SIZE = 1_000;

/**
 * Runs `query` for each batch of ids, paging each batch, and concatenates the
 * rows. A repository error is rethrown with the operation name for context.
 */
export async function selectInBatches<T>(
  ids: readonly string[],
  operation: string,
  query: (
    batch: string[],
    from: number,
    to: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];

  for (let index = 0; index < ids.length; index += IN_BATCH_SIZE) {
    const batch = ids.slice(index, index + IN_BATCH_SIZE);

    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await query(batch, from, from + PAGE_SIZE - 1);
      if (error) throw new Error(`${operation} failed: ${error.message}`);

      const page = (data as T[] | null) ?? [];
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
  }

  return rows;
}
