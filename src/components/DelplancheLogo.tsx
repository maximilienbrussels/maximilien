/** Official press-kit geometry and colours; the variant follows our theme. */
export function DelplancheLogo({ className = "" }: { className?: string }) {
  const base = "https://delplanche.cloud/brand/delplanche-cloud-logo";
  return (
    <span className={`inline-grid ${className}`}>
      <img src={`${base}-dark.svg`} alt="delplanche.cloud" width={706} height={160}
        loading="lazy" className="h-auto w-full object-contain dark:hidden" />
      <img src={`${base}-light.svg`} alt="delplanche.cloud" width={706} height={160}
        loading="lazy" className="hidden h-auto w-full object-contain dark:block" />
    </span>
  );
}