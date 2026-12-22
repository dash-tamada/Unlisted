/**
 * The wide banner under the event title.
 *
 * Organisers upload artwork at whatever aspect they have — a 3:4 poster, a
 * 16:9 key visual, sometimes a square social crop. Cropping to fill a fixed
 * band would decapitate a portrait poster; letterboxing leaves dead bars.
 * So the image is CONTAINED at its own aspect, and a blurred, scaled copy of
 * the same image fills whatever is left over. Nothing is cut off, nothing is
 * empty, and the fill is always in the artwork's own colours.
 *
 * A Server Component: the banner is the largest thing on the page and should
 * be in the initial HTML rather than waiting on hydration.
 */
export function EventMediaStrip({
  name,
  poster,
  photos,
}: {
  name: string;
  poster: string | null;
  photos: { id: string; url: string }[];
}) {
  if (!poster) return null;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <div className="page-slit relative aspect-[16/9] w-full overflow-hidden rounded-card bg-surface-container sm:aspect-[2.2/1]">
        {/* Fill layer — scaled past the frame so the blur has material to
            work with at the edges instead of smearing the frame's own
            border inward. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={poster}
          alt=""
          aria-hidden
          className="absolute inset-0 h-full w-full scale-125 object-cover blur-2xl saturate-150"
        />
        <div className="absolute inset-0 bg-surface/10" />

        {/* The artwork itself, whole. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={poster}
          alt={name}
          className="absolute inset-0 mx-auto h-full w-auto max-w-full object-contain"
        />
      </div>

      {photos.length > 0 && (
        <div className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="aspect-[4/3] w-[62%] shrink-0 snap-start overflow-hidden rounded-card bg-surface-container sm:w-[30%]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt="" loading="lazy" className="h-full w-full object-cover" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
