import type { GestureState } from '../game/input/ThrowGesture';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export class AimHud {
  private readonly element: HTMLDivElement;
  private readonly svg: SVGSVGElement;
  private readonly line: SVGLineElement;
  private readonly readout: HTMLSpanElement;
  private readonly powerFill: HTMLDivElement;

  constructor(container: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'aim-hud';
    this.element.setAttribute('aria-hidden', 'true');

    this.svg = document.createElementNS(SVG_NAMESPACE, 'svg');
    this.svg.setAttribute('class', 'aim-hud__guide');

    this.line = document.createElementNS(SVG_NAMESPACE, 'line');
    this.line.setAttribute('class', 'aim-hud__guide-line');
    this.svg.appendChild(this.line);

    const panel = document.createElement('div');
    panel.className = 'aim-hud__panel';

    this.readout = document.createElement('span');
    this.readout.className = 'aim-hud__readout';

    const powerTrack = document.createElement('div');
    powerTrack.className = 'aim-hud__power-track';

    this.powerFill = document.createElement('div');
    this.powerFill.className = 'aim-hud__power-fill';
    powerTrack.appendChild(this.powerFill);

    panel.append(this.readout, powerTrack);
    this.element.append(this.svg, panel);
    container.appendChild(this.element);
    this.hide();
  }

  update(state: GestureState): void {
    const bounds = this.element.getBoundingClientRect();
    this.svg.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`);
    this.line.setAttribute('x1', String(state.start.x));
    this.line.setAttribute('y1', String(state.start.y));
    this.line.setAttribute('x2', String(state.current.x));
    this.line.setAttribute('y2', String(state.current.y));

    const powerPercent = Math.round(state.parameters.power * 100);
    const angleDegrees = Math.round((state.parameters.angleRadians * 180) / Math.PI);
    this.readout.textContent = `Сила ${powerPercent}% · Угол ${angleDegrees}°`;
    this.powerFill.style.transform = `scaleX(${state.parameters.power})`;
    this.element.dataset.active = 'true';
  }

  hide(): void {
    this.element.dataset.active = 'false';
  }

  dispose(): void {
    this.element.remove();
  }
}
