interface PlaceholderPageProps {
  title: string;
  milestone: string;
}

/**
 * Shared shell for M1 placeholder routes. Each page states what it is and which
 * milestone fills it in.
 */
export function PlaceholderPage({ title, milestone }: PlaceholderPageProps) {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <h1 className="text-xl font-medium tracking-tight text-black sm:text-2xl">{title}</h1>
      <div className="mt-5 rounded-lg border border-gray-200 bg-white p-6">
        <p className="text-sm text-gray-600">Arrives in {milestone}.</p>
      </div>
    </div>
  );
}
