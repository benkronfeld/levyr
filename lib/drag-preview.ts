/**
 * Client-only floating preview for pointer-based row dragging. Clones the
 * rendered row into a fixed, opaque element that follows the pointer, so the
 * drag reads as the row itself being carried over the page. The copy keeps the
 * row's normal look; only borders it already has turn white. Uses the DOM
 * directly; import only from client components.
 */

const PREVIEW_ATTRIBUTE = "data-drag-preview";

/** Marks the FLIP animations this feature owns so they can be replaced. */
export const REORDER_ANIMATION_ID = "drag-reorder";

/** Vertical slide duration; matches the People/Companies pill's 200 ms. */
export const REORDER_DURATION_MS = 200;

export interface DragPreview {
  /** Move the preview so the original grab point stays under the pointer. */
  move: (clientX: number, clientY: number) => void;
  remove: () => void;
}

/** A cloned subtree must not duplicate DOM ids used by aria references. */
function stripIds(element: Element): void {
  element.removeAttribute("id");
  for (const child of element.querySelectorAll("[id]")) {
    child.removeAttribute("id");
  }
}

/** The cell widths of the source row, in order. */
function cellWidths(row: Element): number[] {
  return Array.from(row.querySelectorAll(":scope > th, :scope > td")).map(
    (cell) => cell.getBoundingClientRect().width,
  );
}

/** The colour a see-through element is drawn on, so the copy looks the same. */
function backdropColor(element: Element): string {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor;
    // Skips see-through and faint tints, such as a hover wash.
    if (color !== "transparent" && !/(^rgba\(.*,\s*0(\.\d+)?|\/\s*[\d.]+%?)\)$/.test(color)) {
      return color;
    }
  }
  return "var(--background)";
}

/** Whitens the lines an element already draws; adds none. */
function whitenBorders(element: HTMLElement): void {
  element.style.borderColor = "#fff";
}

/**
 * Builds the floating copy. `source` is the row element that was pressed
 * (a `<tr>` or a `<div>`); `clientX/clientY` are the pointerdown coordinates so
 * the copy keeps the exact grab offset.
 */
export function createDragPreview(
  source: HTMLElement,
  clientX: number,
  clientY: number,
): DragPreview {
  const rect = source.getBoundingClientRect();
  const offsetX = clientX - rect.left;
  const offsetY = clientY - rect.top;

  const wrapper = document.createElement("div");
  wrapper.setAttribute(PREVIEW_ATTRIBUTE, "");
  wrapper.style.cssText = [
    "position:fixed",
    "left:0",
    "top:0",
    "z-index:9999",
    "pointer-events:none",
    `background:${backdropColor(source)}`,
    `border-radius:${getComputedStyle(source).borderRadius}`,
    "will-change:transform",
    `transform:translate(${rect.left}px, ${rect.top}px)`,
  ].join(";");

  if (source.tagName === "TR") {
    const tableEl = source.closest("table");
    const tableWidth = tableEl?.getBoundingClientRect().width ?? rect.width;
    const widthByCell = cellWidths(source);

    const row = source.cloneNode(true) as HTMLTableRowElement;
    stripIds(row);
    const cloneCells = Array.from(
      row.querySelectorAll(":scope > th, :scope > td"),
    ) as HTMLElement[];
    cloneCells.forEach((cell, index) => {
      const width = widthByCell[index];
      if (width !== undefined) cell.style.width = `${width}px`;
      whitenBorders(cell);
    });
    whitenBorders(row);
    // The copy is alone in its table; it has the line the original had.
    row.style.borderBottomWidth = getComputedStyle(source).borderBottomWidth;

    const table = document.createElement("table");
    if (tableEl !== null) table.className = tableEl.className;
    table.style.width = `${tableWidth}px`;
    table.style.tableLayout = "fixed";
    // Collapsed, as on the page: that is what draws the row's own line.
    table.style.borderCollapse = "collapse";

    const body = document.createElement("tbody");
    body.appendChild(row);
    table.appendChild(body);

    wrapper.style.width = `${tableWidth}px`;
    wrapper.appendChild(table);
  } else {
    const clone = source.cloneNode(true) as HTMLElement;
    stripIds(clone);
    clone.style.width = "100%";
    whitenBorders(clone);
    wrapper.style.width = `${rect.width}px`;
    wrapper.appendChild(clone);
  }

  document.body.appendChild(wrapper);

  return {
    move(nextX, nextY) {
      wrapper.style.transform = `translate(${nextX - offsetX}px, ${nextY - offsetY}px)`;
    },
    remove() {
      wrapper.remove();
    },
  };
}
