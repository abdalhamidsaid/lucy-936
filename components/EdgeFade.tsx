'use client';
import { useEffect } from 'react';

/* The shell hides every scrollbar; where content runs past an edge, a soft fade
   takes its place so it is still obvious there is more. Scrolling itself is
   untouched: wheel, trackpad, touch and keyboard all still move the content. */
const SEL = '.rail, .panel-body, .cosmos-drawer, .cosmos-drawer-body, .dialog-body, .xp-acc-body';

function paint(el: HTMLElement) {
  const cs = getComputedStyle(el);
  const scrollY = cs.overflowY === 'auto' || cs.overflowY === 'scroll';
  const scrollX = cs.overflowX === 'auto' || cs.overflowX === 'scroll';
  const axis = scrollX && !scrollY ? 'x' : 'y';
  if (el.getAttribute('data-fade') !== axis) el.setAttribute('data-fade', axis);

  if (axis === 'x') {
    const max = el.scrollWidth - el.clientWidth;
    const rtl = cs.direction === 'rtl';
    // in RTL scrollLeft is 0 at the start (the right edge) and runs negative towards the end
    const pos = rtl ? -el.scrollLeft : el.scrollLeft;
    el.style.setProperty('--fl', pos < max - 2 ? '18px' : '0px');
    el.style.setProperty('--fr', pos > 2 ? '18px' : '0px');
  } else {
    el.style.setProperty('--ft', el.scrollTop > 2 ? '18px' : '0px');
    el.style.setProperty(
      '--fb',
      el.scrollTop + el.clientHeight < el.scrollHeight - 2 ? '26px' : '0px',
    );
  }
}

export default function EdgeFade() {
  useEffect(() => {
    let raf = 0;
    const paintAll = () => {
      raf = 0;
      document.querySelectorAll<HTMLElement>('[data-fade]').forEach(paint);
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(paintAll);
    };
    const mark = () => {
      document.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (!el.hasAttribute('data-fade')) {
          el.setAttribute('data-fade', 'y');
          paint(el);
        }
      });
    };
    const onScroll = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t && t.nodeType === 1 && t.hasAttribute('data-fade')) paint(t);
      else queue();
    };
    mark();
    const mo = new MutationObserver(() => {
      mark();
      queue();
    });
    mo.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', queue);
    const ro = new ResizeObserver(queue);
    ro.observe(document.body);
    queue();
    return () => {
      mo.disconnect();
      ro.disconnect();
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', queue);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}

