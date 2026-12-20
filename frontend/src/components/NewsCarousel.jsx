import { useEffect, useRef, useState } from "react";

export default function NewsCarousel({ items }) {
  const track = useRef(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);

  useEffect(() => {
    const element = track.current;
    if (!element) return undefined;
    let frame = 0;
    const updateControls = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setCanGoBack(element.scrollLeft > 1);
        setCanGoForward(element.scrollLeft + element.clientWidth < element.scrollWidth - 1);
        frame = 0;
      });
    };
    updateControls();
    element.addEventListener("scroll", updateControls, { passive: true });
    window.addEventListener("resize", updateControls);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      element.removeEventListener("scroll", updateControls);
      window.removeEventListener("resize", updateControls);
    };
  }, [items.length]);

  const move = (direction) => {
    const element = track.current;
    const firstSlide = element?.firstElementChild;
    if (!element || !firstSlide) return;
    const gap = Number.parseFloat(window.getComputedStyle(element).columnGap) || 0;
    element.scrollBy({ left: direction * (firstSlide.getBoundingClientRect().width + gap), behavior: "smooth" });
  };

  return (
    <div className="news-carousel" role="region" aria-label="Latest news carousel" aria-roledescription="carousel">
      <div className="news-carousel-controls">
        <p>Browse the latest headlines</p>
        <div>
          <button type="button" aria-label="Previous stories" disabled={!canGoBack} onClick={() => move(-1)}>←</button>
          <button type="button" aria-label="Next stories" disabled={!canGoForward} onClick={() => move(1)}>→</button>
        </div>
      </div>
      <div className="news-track" ref={track} aria-label="News stories" tabIndex="0">
        {items.map((item, index) => (
          <article className="card news-slide" key={item.title} role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${items.length}`}>
            {item.image
              ? <img className={`thumb${item.imageFit === "contain" ? " contain" : ""}`} src={`/images/${item.image}`} alt={item.imageAlt || ""} width="640" height="360" loading="lazy" />
              : <div className="art">{item.art}</div>}
            <div className="body">
              {item.category && <p className="news-category">{item.category}</p>}
              <h3><a href={item.url}>{item.title}</a></h3>
              <time dateTime={item.iso}>{item.date}</time>
            </div>
          </article>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">{items.length} news stories. Use the previous and next story buttons to browse.</p>
    </div>
  );
}
