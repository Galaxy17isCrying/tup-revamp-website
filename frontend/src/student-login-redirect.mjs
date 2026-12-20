export function resolveStudentLoginDestination(search) {
  const next = new URLSearchParams(search).get("next");
  if (next === "/library.html") return next;
  const reservationReturn = next?.match(/^\/library\.html\?reserve=(\d+)$/);
  if (reservationReturn) return `/library.html?reserve=${reservationReturn[1]}`;
  const bookReturn = next?.match(/^\/library-book\.html\?source=(campus|openlibrary)&id=([^&]+)&(save|rent)=1$/);
  if (bookReturn && (
    (bookReturn[1] === "campus" && /^\d+$/.test(bookReturn[2]))
    || (bookReturn[1] === "openlibrary" && /^OL\d+W$/.test(bookReturn[2]))
  )) return next;
  return "/portal.html";
}
