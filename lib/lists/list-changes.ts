/** The editable fields of a list. */
export interface ListFields {
  name: string;
  folder_id: string | null;
}

/**
 * The fields the dialog actually changed, or null when none did. Sending an
 * untouched folder from a stale tab would move the list back.
 */
export function changedListFields(
  initial: ListFields,
  values: ListFields,
): Partial<ListFields> | null {
  const changes: Partial<ListFields> = {};
  if (values.name !== initial.name) changes.name = values.name;
  if (values.folder_id !== initial.folder_id) {
    changes.folder_id = values.folder_id;
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
