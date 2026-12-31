import { PageSpinner } from "@/components/common/page-spinner";

/**
 * The only route loading state: it shows when moving between main sections.
 * Pages inside a section have none on purpose; they are fetched ahead.
 */
export default function SectionLoading() {
  return <PageSpinner />;
}
