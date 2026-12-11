const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export class ThrowTutorial {
  private readonly element: HTMLDivElement;

  constructor(container: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'throw-tutorial';

    const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
    svg.setAttribute('class', 'throw-tutorial__gesture');
    svg.setAttribute('viewBox', '0 0 320 140');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.innerHTML = [
      '<path class="throw-tutorial__swipe-shadow" d="M64 104 L256 44"/>',
      '<path class="throw-tutorial__swipe" d="M64 104 L256 44" pathLength="100"/>',
      '<circle class="throw-tutorial__origin" cx="64" cy="104" r="7"/>',
      '<g class="throw-tutorial__finger">',
      '<circle class="throw-tutorial__finger-ring" r="18"/>',
      '<circle class="throw-tutorial__finger-center" r="7"/>',
      '</g>',
    ].join('');

    const label = document.createElement('span');
    label.className = 'throw-tutorial__label';
    label.textContent = 'Проведите в сторону броска';
    this.element.append(svg, label);
    container.appendChild(this.element);
    this.hide();
  }

  show(): void {
    if (this.element.dataset.visible === 'true') {
      return;
    }
    this.element.dataset.visible = 'true';
    this.element.removeAttribute('aria-hidden');
  }

  hide(): void {
    if (this.element.dataset.visible === 'false') {
      return;
    }
    this.element.dataset.visible = 'false';
    this.element.setAttribute('aria-hidden', 'true');
  }

  dispose(): void {
    this.element.remove();
  }
}
