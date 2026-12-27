"use client";

export function CountryFlagImg({
  isoCode,
  name,
  className = "w-5 h-3.5 object-cover rounded-[2px] border border-slate-200 dark:border-zinc-700 shrink-0",
}: {
  isoCode?: string;
  name?: string;
  className?: string;
}) {
  if (!isoCode) return null;
  const code = isoCode.toLowerCase();
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://flagcdn.com/w40/${code}.png`}
      srcSet={`https://flagcdn.com/w80/${code}.png 2x`}
      alt={name || code}
      loading="lazy"
      className={className}
    />
  );
}
