export function makeDraggable(panel: HTMLElement, header: HTMLElement): void {
  let drag: AbortController | null = null;
  let offsetX = 0;
  let offsetY = 0;

  header.addEventListener("mousedown", (event) => {
    if ((event.target as HTMLElement).closest(".fp-close")) return;

    const startX = event.clientX - offsetX;
    const startY = event.clientY - offsetY;

    drag?.abort();
    drag = new AbortController();
    const { signal } = drag;

    document.addEventListener(
      "mousemove",
      (move) => {
        move.preventDefault();
        offsetX = move.clientX - startX;
        offsetY = move.clientY - startY;
        panel.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
      },
      { signal },
    );
    document.addEventListener("mouseup", () => drag?.abort(), { signal });
  });
}
