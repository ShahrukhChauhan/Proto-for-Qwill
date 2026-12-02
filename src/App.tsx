import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarEngine, BarState } from './bar3d';
import {
  BITS,
  FLAVOURS,
  HERO_BITS,
  INSIDE_STEPS,
  INTRO_VIDEO_URL,
  clamp,
  cubicBezier,
  easeInOutSine,
  hexWithAlpha,
  lerp,
  seededRand,
  spriteCss,
} from './data';

type NavSectionId = 'flavors' | 'inside' | 'shop' | 'range';

const ARC_SLOTS = [
  { dx: 0, dy: 0, h: 430, rz: 0, ry: 0 },
  { dx: 245, dy: 24, h: 330, rz: 4, ry: 16 },
  { dx: 452, dy: 44, h: 312, rz: 8, ry: 26 },
  { dx: 660, dy: 80, h: 296, rz: 12, ry: 34 },
  { dx: 860, dy: 118, h: 280, rz: 15, ry: 40 },
];

interface StormPieceMeta {
  a: number;
  ph: number;
  spin: number;
  sizeFactor: number;
  useActiveBit: boolean;
  fallbackBit: number;
}

function buildStormMeta(): StormPieceMeta[] {
  const rand = seededRand(8129);
  const out: StormPieceMeta[] = [];
  for (let i = 0; i < 20; i++) {
    out.push({
      a: rand() * Math.PI * 2,
      ph: i / 20 + rand() * 0.03,
      spin: (rand() < 0.5 ? -1 : 1) * 360,
      sizeFactor: 0.7 + rand() * 0.7,
      useActiveBit: rand() < 0.7,
      fallbackBit: Math.floor(rand() * 5),
    });
  }
  return out;
}

function BrandMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 36 36" aria-hidden="true">
      <circle className="disc" cx="18" cy="18" r="18" fill="currentColor" />
      <path
        className="peak"
        d="M7.5 25.5L15.2 13.8L19.4 20.1L22.3 16.4L28.5 25.5H7.5Z"
        fill="#f0e8e0"
      />
    </svg>
  );
}

function StepIcon({ index }: { index: number }) {
  if (index === 0) {
    // Leaf
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 5c-6.5 0-12 3.8-12 10.5 0 1.4.4 2.6 1 3.5 1.8.4 3.4.5 4.8.5 6.2 0 10.2-4.8 10.2-11.5V5h-4Z" />
        <path d="M6 19c2.5-3.5 6-6.5 10.5-8.5" />
      </svg>
    );
  }
  if (index === 1) {
    // Four grains
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <ellipse cx="8.5" cy="8.5" rx="2.5" ry="4" transform="rotate(-30 8.5 8.5)" />
        <ellipse cx="15.5" cy="8.5" rx="2.5" ry="4" transform="rotate(30 15.5 8.5)" />
        <ellipse cx="8.5" cy="15.5" rx="2.5" ry="4" transform="rotate(30 8.5 15.5)" />
        <ellipse cx="15.5" cy="15.5" rx="2.5" ry="4" transform="rotate(-30 15.5 15.5)" />
      </svg>
    );
  }
  if (index === 2) {
    // Heart
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20s-7-4.5-8.5-9.2C2.3 7.1 5 4.5 8.2 4.5c2 0 3.2 1 3.8 2.1.6-1.1 1.8-2.1 3.8-2.1 3.2 0 5.9 2.6 4.7 6.3C19 15.5 12 20 12 20Z" />
      </svg>
    );
  }
  // Bolt
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 2L4.5 13.5H12L11 22l8.5-11.5H12L13 2Z" />
    </svg>
  );
}

function measureCanvasText(text: string, font: string): number {
  const c = measureCanvasText as unknown as { canvas?: HTMLCanvasElement };
  if (!c.canvas) c.canvas = document.createElement('canvas');
  const ctx = c.canvas.getContext('2d');
  if (!ctx) return text.length * 60;
  ctx.font = font;
  return ctx.measureText(text).width;
}

function computeTitleFontSize(name: string, vw: number, vh: number, heroH: number): string {
  const upper = name.toUpperCase();
  const isPhone = vw < 820;
  const isLandscapePhone = vw <= 899 && vh <= 480 && vw > vh;
  if (isLandscapePhone) {
    return '36px';
  }
  if (isPhone) {
    const words = upper.split(' ');
    let maxW = 1;
    for (const w of words) {
      maxW = Math.max(maxW, measureCanvasText(w, '400 100px "Archivo Black", sans-serif'));
    }
    const base = clamp(0.125 * vw, 40, 64);
    const fit = ((vw - 36) * 100) / maxW;
    return `${Math.min(base, fit)}px`;
  }
  const u = Math.min(vw / 1440, vh / 900);
  const w = Math.max(1, measureCanvasText(upper, '400 100px "Archivo Black", sans-serif'));
  const size = Math.min(96 * u, (760 * u * 100) / w);
  return `${size}px`;
}

export default function App() {
  const prefersReduced = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  // Intro state
  const [introGone, setIntroGone] = useState(prefersReduced);
  const [introCream, setIntroCream] = useState(false);
  const [stampOn, setStampOn] = useState(false);
  const [heroEntered, setHeroEntered] = useState(prefersReduced);

  // Hero state (starts at Berry Oat = index 1, counter "02")
  const [activeFlavour, setActiveFlavour] = useState(1);
  const [autoplay, setAutoplay] = useState(!prefersReduced);
  const [titleText, setTitleText] = useState(FLAVOURS[1].name);
  const [titleFontSize, setTitleFontSize] = useState('calc(96 * var(--u))');
  const [countText, setCountText] = useState('02');

  // Nav state
  const [activeNav, setActiveNav] = useState<NavSectionId>('flavors');
  const [navTone, setNavTone] = useState<'hero' | 'light' | 'dark'>('hero');
  const [cartCount, setCartCount] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Section 2 state
  const [insideStep, setInsideStep] = useState(0);
  const [insideDisplayStep, setInsideDisplayStep] = useState(0);
  const [insideDisplayFlav, setInsideDisplayFlav] = useState(1);

  // Section 3 reveal state
  const [shopVisible, setShopVisible] = useState(prefersReduced);

  // Section 4 builder state
  const [builderHeadVisible, setBuilderHeadVisible] = useState(prefersReduced);
  const [slots, setSlots] = useState<(number | null)[]>([null, null, null]);
  const [glowColor, setGlowColor] = useState('rgba(148,189,180,.72)');
  const [glowPulseKey, setGlowPulseKey] = useState(0);
  const [buyAdded, setBuyAdded] = useState(false);

  // Refs for DOM & animation loop
  const engineRef = useRef<BarEngine | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const revealRef = useRef<HTMLDivElement | null>(null);
  const arcRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const titleOutRef = useRef<HTMLSpanElement | null>(null);
  const titleInRef = useRef<HTMLSpanElement | null>(null);
  const countRef = useRef<HTMLDivElement | null>(null);
  const bitRefs = useRef<(HTMLDivElement | null)[]>([]);

  const navPillRef = useRef<HTMLDivElement | null>(null);
  const navHlRef = useRef<HTMLDivElement | null>(null);
  const navLinkRefs = useRef<Record<NavSectionId, HTMLAnchorElement | null>>({
    flavors: null,
    inside: null,
    shop: null,
    range: null,
  });
  const basketRef = useRef<HTMLButtonElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);

  const insideRef = useRef<HTMLElement | null>(null);
  const inPinDarkRef = useRef<HTMLDivElement | null>(null);
  const inBackFrameRef = useRef<HTMLDivElement | null>(null);
  const inNumRef = useRef<HTMLDivElement | null>(null);
  const inBarRef = useRef<HTMLDivElement | null>(null);
  const inFrontRef = useRef<HTMLDivElement | null>(null);
  const inFrontFrameRef = useRef<HTMLDivElement | null>(null);
  const inHeadRef = useRef<HTMLHeadingElement | null>(null);
  const inCapRef = useRef<HTMLParagraphElement | null>(null);
  const stormPieceRefs = useRef<(HTMLDivElement | null)[]>([]);

  const shopRef = useRef<HTMLElement | null>(null);
  const cardsContainerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardPkRefs = useRef<(HTMLDivElement | null)[]>([]);

  const rangeRef = useRef<HTMLElement | null>(null);
  const slotBarRefs = useRef<(HTMLDivElement | null)[]>([]);

  const stormMeta = useMemo(() => buildStormMeta(), []);

  // Mutable animation runtime state
  const animRef = useRef({
    pos: prefersReduced ? 1 : -2.6,
    target: 1,
    activeFlav: 1,
    heroEntered: prefersReduced,
    autoplay: !prefersReduced,
    lastInteract: performance.now(),
    dragging: false,

    // Slide tween
    slideActive: false,
    slideStart: 0,
    slideDur: 650,
    slideFrom: 1,
    slideTo: 1,
    slideDir: 1,
    slideCurve: 'glide' as 'glide' | 'entrance',
    swapFired: true,

    // Reveal circle tween
    revealActive: false,
    revealStart: 0,
    revealColor: FLAVOURS[1].color,

    // Smooth wheel scroll
    smoothActive: false,
    scrollTarget: 0,
    scrollCurrent: 0,

    // Section 2 flip tween
    currentStep: 0,
    flipAngle: 0,
    flipActive: false,
    flipStart: 0,
    flipDur: 720,
    flipFrom: 0,
    flipTo: 0,
    stepTextTimer: 0 as number | undefined,

    // Shop live card tilt & poke
    liveTiltX: 0,
    liveTiltY: 0,
    pokeActive: false,
    pokeStart: 0,
    phoneShopCentered: false,
  });

  const builderTouchedRef = useRef(false);
  const introTimersRef = useRef<{ stamp?: number; hero?: number; failsafe?: number; fallback?: number }>({});
  const introStateRef = useRef({ stampShown: false, entered: prefersReduced });
  const toastTimerRef = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  // Update nav highlight pill position
  const updateNavHighlight = useCallback((id: NavSectionId) => {
    const link = navLinkRefs.current[id];
    const hl = navHlRef.current;
    if (!link || !hl) return;
    hl.style.left = `${link.offsetLeft}px`;
    hl.style.width = `${link.offsetWidth}px`;
  }, []);

  useEffect(() => {
    updateNavHighlight(activeNav);
  }, [activeNav, heroEntered, updateNavHighlight]);

  // Title sizing helper
  const refreshTitleSize = useCallback((name: string) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const heroH = heroRef.current ? heroRef.current.getBoundingClientRect().height : vh;
    setTitleFontSize(computeTitleFontSize(name, vw, vh, heroH));
  }, []);

  useEffect(() => {
    refreshTitleSize(titleText);
    document.fonts.ready.then(() => {
      refreshTitleSize(animRef.current ? FLAVOURS[animRef.current.activeFlav].name : titleText);
      updateNavHighlight(activeNav);
    });
  }, [titleText, activeNav, refreshTitleSize, updateNavHighlight]);

  // Animate title letter-rise & counter crossfade
  const animateTitleAndCounter = useCallback(
    (nextFlav: number, dir: number) => {
      const nextName = FLAVOURS[nextFlav].name;
      const nextCount = `0${nextFlav + 1}`;
      refreshTitleSize(nextName);

      if (prefersReduced) {
        setTitleText(nextName);
        setCountText(nextCount);
        return;
      }

      // Outgoing title letters
      const inEl = titleInRef.current;
      const outEl = titleOutRef.current;
      if (inEl && outEl) {
        outEl.innerHTML = inEl.innerHTML;
        outEl.style.opacity = '1';
        const outChars = Array.from(outEl.querySelectorAll<HTMLElement>('.ch'));
        const outY = dir >= 0 ? '-110%' : '110%';
        outChars.forEach((ch, idx) => {
          ch.animate(
            [
              { transform: 'translateY(0%)', opacity: 1 },
              { transform: `translateY(${outY})`, opacity: 0 },
            ],
            {
              duration: 300,
              delay: idx * 11,
              easing: 'cubic-bezier(.45,0,.75,.3)',
              fill: 'forwards',
            }
          );
        });
      }

      setTitleText(nextName);
      requestAnimationFrame(() => {
        const newInEl = titleInRef.current;
        if (!newInEl) return;
        const inChars = Array.from(newInEl.querySelectorAll<HTMLElement>('.ch'));
        const startY = dir >= 0 ? '110%' : '-110%';
        inChars.forEach((ch, idx) => {
          ch.animate(
            [
              { transform: `translateY(${startY})`, opacity: 0 },
              { transform: 'translateY(0%)', opacity: 1 },
            ],
            {
              duration: 620,
              delay: 120 + idx * 22,
              easing: 'cubic-bezier(.22,1,.36,1)',
              fill: 'both',
            }
          );
        });
      });

      // Counter crossfade
      const cEl = countRef.current;
      if (cEl) {
        cEl.animate(
          [
            { translate: '0 0px', opacity: 1 },
            { translate: '0 -10px', opacity: 0 },
          ],
          {
            duration: 220,
            easing: 'cubic-bezier(.5,0,.75,0)',
            fill: 'forwards',
          }
        );
        window.setTimeout(() => {
          setCountText(nextCount);
          cEl.animate(
            [
              { translate: '0 14px', opacity: 0 },
              { translate: '0 0px', opacity: 1 },
            ],
            {
              duration: 380,
              easing: 'cubic-bezier(.22,1,.36,1)',
              fill: 'forwards',
            }
          );
        }, 60);
      } else {
        setCountText(nextCount);
      }
    },
    [prefersReduced, refreshTitleSize]
  );

  // Start colour reveal + UI swap for flavour change
  const triggerFlavourChange = useCallback(
    (nextFlav: number, dir: number) => {
      const a = animRef.current;
      if (a.activeFlav === nextFlav) return;

      // Finish any running reveal immediately
      if (a.revealActive) {
        document.documentElement.style.setProperty('--flav', a.revealColor);
        if (revealRef.current) {
          revealRef.current.style.setProperty('--rv', 'transparent');
          revealRef.current.style.maskImage = '';
          revealRef.current.style.webkitMaskImage = '';
          revealRef.current.classList.remove('mask-mode');
        }
        a.revealActive = false;
      }

      a.activeFlav = nextFlav;
      setActiveFlavour(nextFlav);
      animateTitleAndCounter(nextFlav, dir);

      // If section 2 is on step 04, crossfade its headline
      if (a.currentStep === 3) {
        const hEl = inHeadRef.current;
        if (hEl && !prefersReduced) {
          hEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });
          window.setTimeout(() => {
            setInsideDisplayFlav(nextFlav);
            hEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, fill: 'forwards' });
          }, 180);
        } else {
          setInsideDisplayFlav(nextFlav);
        }
      } else {
        setInsideDisplayFlav(nextFlav);
      }

      const newColor = FLAVOURS[nextFlav].color;
      if (prefersReduced) {
        document.documentElement.style.setProperty('--flav', newColor);
        return;
      }

      a.revealActive = true;
      a.revealStart = performance.now();
      a.revealColor = newColor;
      if (revealRef.current) {
        revealRef.current.style.setProperty('--rv', newColor);
        revealRef.current.classList.add('mask-mode');
      }
    },
    [animateTitleAndCounter, prefersReduced]
  );

  // Slide arc to new target index
  const goTo = useCallback(
    (nextTarget: number, customDur?: number, immediateSwap = false) => {
      const a = animRef.current;
      const dir = nextTarget >= a.pos ? 1 : -1;
      a.target = nextTarget;
      a.lastInteract = performance.now();

      const nextFlav = ((nextTarget % 5) + 5) % 5;

      if (prefersReduced) {
        a.pos = nextTarget;
        a.slideActive = false;
        triggerFlavourChange(nextFlav, dir);
        return;
      }

      const slotsMoved = Math.abs(nextTarget - a.pos);
      const dur = customDur ?? 650 + Math.max(0, slotsMoved - 1) * 160;
      a.slideActive = true;
      a.slideStart = performance.now();
      a.slideDur = dur;
      a.slideFrom = a.pos;
      a.slideTo = nextTarget;
      a.slideDir = dir;
      a.slideCurve = 'glide';

      if (immediateSwap) {
        a.swapFired = true;
        if (nextFlav !== a.activeFlav) {
          triggerFlavourChange(nextFlav, dir);
        }
      } else {
        a.swapFired = nextFlav === a.activeFlav;
      }
    },
    [prefersReduced, triggerFlavourChange]
  );

  // Start floating bits animation
  const startFloatingBits = useCallback(() => {
    bitRefs.current.forEach((el, i) => {
      if (!el) return;
      if (prefersReduced) {
        el.style.opacity = '0.55';
        return;
      }
      el.animate(
        [{ opacity: 0 }, { opacity: 0.6 }],
        {
          duration: 900,
          delay: 300 + 90 * i,
          easing: 'ease-out',
          fill: 'forwards',
        }
      );
      const dx = (i % 2 === 0 ? 1 : -1) * (12 + (i % 3));
      const dy = -(22 + 3 * i);
      const dr = (i % 2 === 0 ? 1 : -1) * (10 + (i % 3));
      el.animate(
        [
          { transform: 'translate(0px, 0px) rotate(0deg)' },
          { transform: `translate(${dx}px, ${dy}px) rotate(${dr}deg)` },
          { transform: 'translate(0px, 0px) rotate(0deg)' },
        ],
        {
          duration: 7000 + 900 * i,
          delay: 300 + 90 * i,
          iterations: Infinity,
          easing: 'ease-in-out',
          composite: 'add',
        }
      );
    });
  }, [prefersReduced]);

  // Enter hero from intro
  const enterHero = useCallback(() => {
    if (introStateRef.current.entered) return;
    introStateRef.current.entered = true;

    const t = introTimersRef.current;
    if (t.stamp) window.clearTimeout(t.stamp);
    if (t.hero) window.clearTimeout(t.hero);
    if (t.failsafe) window.clearTimeout(t.failsafe);
    if (t.fallback) window.clearTimeout(t.fallback);

    document.body.classList.remove('locked');
    setIntroGone(true);
    setHeroEntered(true);

    const a = animRef.current;
    a.heroEntered = true;
    a.lastInteract = performance.now();

    if (prefersReduced) {
      a.pos = 1;
      a.target = 1;
    } else {
      a.pos = -2.6;
      a.target = 1;
      a.slideActive = true;
      a.slideStart = performance.now();
      a.slideDur = 1700;
      a.slideFrom = -2.6;
      a.slideTo = 1;
      a.slideDir = 1;
      a.slideCurve = 'entrance';
      a.swapFired = true;
    }

    startFloatingBits();
  }, [prefersReduced, startFloatingBits]);

  const showStamp = useCallback(() => {
    if (introStateRef.current.stampShown || introStateRef.current.entered) return;
    introStateRef.current.stampShown = true;
    if (introTimersRef.current.fallback) {
      window.clearTimeout(introTimersRef.current.fallback);
    }
    const vid = videoRef.current;
    if (vid) {
      try {
        vid.pause();
      } catch {
        // ignore
      }
    }
    setIntroCream(true);
    setStampOn(true);
    introTimersRef.current.hero = window.setTimeout(() => {
      enterHero();
    }, 380 + 650);
  }, [enterHero]);

  // Intro video lifecycle
  useEffect(() => {
    if (prefersReduced) {
      document.body.classList.remove('locked');
      startFloatingBits();
      return;
    }

    document.body.classList.add('locked');
    const vid = videoRef.current;
    let playbackStarted = false;

    const startPlayback = () => {
      if (!vid || introStateRef.current.stampShown || introStateRef.current.entered) return;
      try {
        vid.currentTime = 0.55;
      } catch {
        // ignore
      }
      const p = vid.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          playbackStarted = true;
        }).catch(() => {
          // autoplay blocked fallback handled by 3.5s timer
        });
      } else {
        playbackStarted = true;
      }
    };

    const onTimeUpdate = () => {
      if (!vid) return;
      if (!vid.paused && vid.currentTime > 0.5) playbackStarted = true;
      if (vid.currentTime >= 4.6) {
        showStamp();
      }
    };

    const onEndedOrError = () => {
      showStamp();
    };

    if (vid) {
      vid.addEventListener('timeupdate', onTimeUpdate);
      vid.addEventListener('ended', onEndedOrError);
      vid.addEventListener('error', onEndedOrError);
      if (vid.readyState >= 3) {
        startPlayback();
      } else {
        vid.addEventListener('canplay', startPlayback, { once: true });
      }
    }

    introTimersRef.current.fallback = window.setTimeout(() => {
      if (!playbackStarted && (!vid || vid.paused || vid.currentTime <= 0.55)) {
        showStamp();
      }
    }, 3500);

    introTimersRef.current.failsafe = window.setTimeout(() => {
      enterHero();
    }, 9000);

    return () => {
      if (vid) {
        vid.removeEventListener('timeupdate', onTimeUpdate);
        vid.removeEventListener('ended', onEndedOrError);
        vid.removeEventListener('error', onEndedOrError);
        vid.removeEventListener('canplay', startPlayback);
      }
      const t = introTimersRef.current;
      if (t.stamp) window.clearTimeout(t.stamp);
      if (t.hero) window.clearTimeout(t.hero);
      if (t.failsafe) window.clearTimeout(t.failsafe);
      if (t.fallback) window.clearTimeout(t.fallback);
    };
  }, [prefersReduced, showStamp, enterHero, startFloatingBits]);

  // Section 2 step crossfade
  const triggerStepCrossfade = useCallback(
    (nextStep: number) => {
      if (animRef.current.stepTextTimer) {
        window.clearTimeout(animRef.current.stepTextTimer);
      }
      if (prefersReduced) {
        setInsideDisplayStep(nextStep);
        setInsideDisplayFlav(animRef.current.activeFlav);
        return;
      }
      const els = [inHeadRef.current, inNumRef.current, inCapRef.current].filter(
        Boolean
      ) as HTMLElement[];

      els.forEach((el) => {
        el.animate(
          [
            { translate: '0 0px', opacity: 1 },
            { translate: '0 -10px', opacity: 0 },
          ],
          { duration: 240, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' }
        );
      });

      animRef.current.stepTextTimer = window.setTimeout(() => {
        setInsideDisplayStep(nextStep);
        setInsideDisplayFlav(animRef.current.activeFlav);
        els.forEach((el) => {
          el.animate(
            [
              { translate: '0 14px', opacity: 0 },
              { translate: '0 0px', opacity: 1 },
            ],
            { duration: 460, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }
          );
        });
      }, 40);
    },
    [prefersReduced]
  );

  // Initialize Three.js engine & main animation frame loop
  useEffect(() => {
    const canvas = document.getElementById('gl') as HTMLCanvasElement | null;
    if (!canvas) return;

    const engine = new BarEngine(canvas);
    engineRef.current = engine;
    engine.loadAssets().catch(() => {
      // keep running gracefully
    });

    const onResize = () => {
      const { vw, vh } = engine.updateCameraAndSize();
      refreshTitleSize(FLAVOURS[animRef.current.activeFlav].name);
      updateNavHighlight(activeNav);
      // Scale section 2 frames immediately
      const isPhone = vw < 820;
      const k = isPhone ? Math.min(vw / 390, vh / 780) : Math.min(vw / 1440, vh / 900);
      const tf = `translate(-50%, -50%) scale(${k})`;
      if (inBackFrameRef.current) inBackFrameRef.current.style.transform = tf;
      if (inFrontFrameRef.current) inFrontFrameRef.current.style.transform = tf;
    };
    onResize();
    window.addEventListener('resize', onResize);

    // Smooth wheel scroll (desktop fine pointer only)
    const onWheel = (e: WheelEvent) => {
      if (prefersReduced) return;
      if (document.body.classList.contains('locked')) return;
      if (e.ctrlKey) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (!window.matchMedia('(pointer: fine)').matches) return;

      e.preventDefault();
      const a = animRef.current;
      const vh = window.innerHeight;
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 36;
      else if (e.deltaMode === 2) dy *= vh;

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
      if (!a.smoothActive) {
        a.scrollCurrent = window.scrollY;
        a.scrollTarget = window.scrollY;
        a.smoothActive = true;
      }
      a.scrollTarget = clamp(a.scrollTarget + dy, 0, maxScroll);
    };

    const cancelSmoothScroll = () => {
      animRef.current.smoothActive = false;
    };

    const onKeyScrollCancel = (e: KeyboardEvent) => {
      if (['Space', 'PageDown', 'PageUp', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.code)) {
        cancelSmoothScroll();
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyScrollCancel);
    window.addEventListener('pointerdown', cancelSmoothScroll);

    let rafId = 0;
    let lastNow = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(64, Math.max(1, now - lastNow));
      lastNow = now;
      const a = animRef.current;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isPhone = vw < 820;

      // 1. Smooth scroll step
      if (a.smoothActive) {
        a.scrollCurrent += (a.scrollTarget - a.scrollCurrent) * (1 - Math.exp(-dt / 120));
        window.scrollTo(0, a.scrollCurrent);
        if (Math.abs(a.scrollTarget - a.scrollCurrent) < 0.5) {
          window.scrollTo(0, a.scrollTarget);
          a.smoothActive = false;
        }
      }

      // 2. Hero slide tween
      if (a.slideActive) {
        const t = clamp((now - a.slideStart) / a.slideDur, 0, 1);
        const eased =
          a.slideCurve === 'entrance'
            ? cubicBezier(0.16, 1, 0.3, 1, t)
            : cubicBezier(0.25, 0.75, 0.2, 1, t);
        a.pos = lerp(a.slideFrom, a.slideTo, eased);

        if (!a.swapFired && t >= 0.12) {
          a.swapFired = true;
          const nextFlav = ((a.slideTo % 5) + 5) % 5;
          if (nextFlav !== a.activeFlav) {
            triggerFlavourChange(nextFlav, a.slideDir);
          }
        }
        if (t >= 1) {
          a.pos = a.slideTo;
          a.slideActive = false;
        }
      }

      // 3. Colour circle reveal
      const heroEl = heroRef.current;
      const heroRect = heroEl ? heroEl.getBoundingClientRect() : null;
      const heroH = heroRect ? heroRect.height : vh;
      const u = isPhone ? Math.min(vw / 560, heroH / 980) : Math.min(vw / 1440, vh / 900);
      const xSpread = isPhone ? 1.02 : 1;
      const arcLocalCy = isPhone ? heroH * 0.4 : heroH / 2 - 78 * u;

      if (a.revealActive && revealRef.current) {
        const t = clamp((now - a.revealStart) / 420, 0, 1);
        const cx = vw / 2;
        const cy = arcLocalCy;
        const R =
          1.45 *
          Math.max(
            Math.hypot(cx, cy),
            Math.hypot(vw - cx, cy),
            Math.hypot(cx, heroH - cy),
            Math.hypot(vw - cx, heroH - cy)
          );
        const r = R * cubicBezier(0.25, 0.75, 0.2, 1, t);
        const f = Math.max(60, 0.35 * r);
        const mask = `radial-gradient(circle at ${cx}px ${cy}px, #000 ${Math.max(0, r - f)}px, transparent ${r}px)`;
        revealRef.current.style.maskImage = mask;
        revealRef.current.style.webkitMaskImage = mask;

        if (t >= 1) {
          document.documentElement.style.setProperty('--flav', a.revealColor);
          revealRef.current.style.setProperty('--rv', 'transparent');
          revealRef.current.style.maskImage = '';
          revealRef.current.style.webkitMaskImage = '';
          revealRef.current.classList.remove('mask-mode');
          a.revealActive = false;
        }
      }

      // 4. Autoplay timer
      if (a.autoplay && a.heroEntered && !a.dragging && !document.hidden && heroRect) {
        const visH = Math.max(0, Math.min(heroRect.bottom, vh) - Math.max(heroRect.top, 0));
        if (visH >= heroRect.height * 0.6 && now - a.lastInteract >= 3200) {
          a.lastInteract = now;
          goTo(a.target + 1);
        }
      }

      // 5. Section 2 pinned math & storm
      const insideEl = insideRef.current;
      const shopEl = shopRef.current;
      const rangeEl = rangeRef.current;
      const insideRect = insideEl ? insideEl.getBoundingClientRect() : null;
      const shopRect = shopEl ? shopEl.getBoundingClientRect() : null;
      const rangeRect = rangeEl ? rangeEl.getBoundingClientRect() : null;

      let p1 = 0;
      let p3 = 0;
      let q = 0;

      if (insideRect) {
        p1 = clamp(1 - insideRect.top / Math.max(1, vh), 0, 1);
        const p = clamp(-insideRect.top / Math.max(1, insideRect.height - vh), 0, 1);
        const step = Math.floor(Math.min(p, 0.759) / 0.19);
        q = clamp((p - 0.76) / 0.24, 0, 1);

        // Sticky #inFront sync
        if (inFrontRef.current) {
          if (insideRect.bottom > 0 && insideRect.top < vh) {
            inFrontRef.current.style.visibility = 'visible';
            const pinY =
              insideRect.top > 0
                ? insideRect.top
                : insideRect.bottom < vh
                ? insideRect.bottom - vh
                : 0;
            inFrontRef.current.style.transform = `translateY(${pinY}px)`;
          } else {
            inFrontRef.current.style.visibility = 'hidden';
          }
        }

        // Step change -> trigger 180deg flip tween
        if (step !== a.currentStep) {
          a.currentStep = step;
          setInsideStep(step);
          const targetRy = INSIDE_STEPS[step].ry;
          if (prefersReduced) {
            a.flipAngle = targetRy;
            a.flipActive = false;
            triggerStepCrossfade(step);
          } else {
            const halfTurns = clamp(Math.abs(targetRy - a.flipAngle) / 180, 0.4, 2);
            const dur = 720 * halfTurns;
            a.flipActive = true;
            a.flipStart = now;
            a.flipDur = dur;
            a.flipFrom = a.flipAngle;
            a.flipTo = targetRy;
            const textDelay = 0.38 * Math.min(dur, 720);
            window.setTimeout(() => triggerStepCrossfade(step), textDelay);
          }
        }

        if (a.flipActive) {
          const ft = clamp((now - a.flipStart) / a.flipDur, 0, 1);
          a.flipAngle = lerp(a.flipFrom, a.flipTo, easeInOutSine(ft));
          if (ft >= 1) {
            a.flipAngle = a.flipTo;
            a.flipActive = false;
          }
        }

        // Storm visual updates
        const frontFade = 1 - clamp(4 * q, 0, 1);
        if (inFrontFrameRef.current) inFrontFrameRef.current.style.opacity = `${frontFade}`;
        if (inNumRef.current) inNumRef.current.style.opacity = `${frontFade}`;
        if (inPinDarkRef.current) {
          inPinDarkRef.current.style.opacity = `${clamp(3.5 * q, 0, 1) * 0.42}`;
        }

        const R = 0.55 * Math.hypot(vw, vh);
        const baseSize = 0.085 * Math.min(vw, vh);
        const activeBit = FLAVOURS[a.activeFlav].bit;
        for (let i = 0; i < 20; i++) {
          const el = stormPieceRefs.current[i];
          if (!el) continue;
          if (q <= 0 || q >= 1 || prefersReduced) {
            el.style.opacity = '0';
            continue;
          }
          const m = stormMeta[i];
          const s = clamp((q - 0.45 * m.ph) / 0.55, 0, 1);
          if (s <= 0 || s >= 1) {
            el.style.opacity = '0';
            continue;
          }
          const bitIdx = m.useActiveBit ? activeBit : m.fallbackBit;
          const bitBox = BITS[bitIdx];
          const css = spriteCss(bitBox, 0);
          const pw = baseSize;
          const ph = baseSize * (bitBox[3] / bitBox[2]);
          const radius = (0.06 + Math.pow(s, 1.5) * 0.95) * R;
          const px = vw / 2 + Math.cos(m.a) * radius;
          const py = vh / 2 + Math.sin(m.a) * radius * 0.8;
          const sc = (0.2 + 1.7 * s) * m.sizeFactor;
          const rot = m.spin * s;
          const op =
            Math.sin(Math.PI * s) * clamp(5 * q, 0, 1) * clamp(6 * (1 - q), 0, 1);

          el.style.width = `${pw}px`;
          el.style.height = `${ph}px`;
          el.style.backgroundSize = css.backgroundSize;
          el.style.backgroundPosition = css.backgroundPosition;
          el.style.opacity = `${op}`;
          el.style.transform = `translate3d(${px - pw / 2}px, ${py - ph / 2}px, 0) scale(${sc}) rotate(${rot}deg)`;
        }
      }

      if (shopRect) {
        p3 = clamp((vh - shopRect.top) / Math.max(1, 0.7 * vh), 0, 1);
        if (isPhone && p3 > 0 && !a.phoneShopCentered) {
          a.phoneShopCentered = true;
          const cardsWrap = cardsContainerRef.current;
          const liveCardEl = cardRefs.current[a.activeFlav];
          if (cardsWrap && liveCardEl) {
            const targetLeft =
              liveCardEl.offsetLeft - (cardsWrap.clientWidth - liveCardEl.clientWidth) / 2;
            cardsWrap.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
          }
        } else if (p3 <= 0) {
          a.phoneShopCentered = false;
        }
      }

      // 6. Update Nav active link & tone
      if (heroRect && insideRect && shopRect && rangeRect) {
        const thresh = vh * 0.35;
        let nextNav: NavSectionId = 'flavors';
        if (insideRect.top <= thresh) nextNav = 'inside';
        if (shopRect.top <= thresh) nextNav = 'shop';
        if (rangeRect.top <= thresh) nextNav = 'range';
        setActiveNav((prev) => (prev === nextNav ? prev : nextNav));

        const navH = isPhone ? 64 : 94 * Math.min(vw / 1440, 1);
        const nextTone: 'hero' | 'light' | 'dark' =
          rangeRect.top <= navH * 0.6
            ? 'dark'
            : shopRect.top <= navH * 0.6
            ? 'light'
            : 'hero';
        setNavTone((prev) => (prev === nextTone ? prev : nextTone));
      }

      // 7. Compute Arc State helper
      const heroTop = heroRect ? heroRect.top : 0;
      const arcCx = vw / 2;
      const arcCy = heroTop + arcLocalCy;

      const computeArcState = (j: number): BarState => {
        const k = j - a.pos;
        const ak = Math.min(4, Math.abs(k));
        const sgn = k < 0 ? -1 : k > 0 ? 1 : 0;
        const i0 = Math.floor(ak);
        const i1 = Math.min(4, i0 + 1);
        const f = ak - i0;

        const dx = sgn * lerp(ARC_SLOTS[i0].dx, ARC_SLOTS[i1].dx, f) * u * xSpread;
        const dy = lerp(ARC_SLOTS[i0].dy, ARC_SLOTS[i1].dy, f) * u;
        const h = lerp(ARC_SLOTS[i0].h, ARC_SLOTS[i1].h, f) * u;
        let rz = sgn * lerp(ARC_SLOTS[i0].rz, ARC_SLOTS[i1].rz, f);
        const ry = sgn * lerp(ARC_SLOTS[i0].ry, ARC_SLOTS[i1].ry, f);
        const z = -ak * 34 * u;
        const op = ak <= 3.3 ? 1 : 1 - clamp((ak - 3.3) / 0.6, 0, 1);

        let yOffset = 0;
        if (!prefersReduced) {
          const b = Math.sin((now / 4600) * Math.PI * 2 + 1.37 * j);
          yOffset = -(0.5 * b + 0.5) * 9 * u;
          rz += 0.4 * b;
        }

        return {
          x: arcCx + dx,
          y: arcCy + dy + yOffset,
          h,
          rz,
          ry,
          rx: 0,
          z,
          op,
          sx: 1,
          sy: 1,
          shadow: 1,
        };
      };

      // 8. Place Pool Bars
      const baseJ = Math.floor(a.pos);
      const jT = Math.round(a.target);
      const otherFade = 1 - clamp(1.6 * p1, 0, 1);

      for (let slot = 0; slot < 11; slot++) {
        const j = baseJ + (slot - 5);
        if (j === jT) {
          engine.updatePoolBar(slot, null, 0, j);
          continue;
        }
        const st = computeArcState(j);
        st.op *= otherFade;
        const flav = ((j % 5) + 5) % 5;
        engine.updatePoolBar(slot, st, flav, j);
      }

      // 9. Place Traveller Bar (A -> B -> C)
      const flavT = ((jT % 5) + 5) % 5;
      const stateA = computeArcState(jT);

      let state = stateA;
      if (p1 > 0 && inBarRef.current) {
        const inBarRect = inBarRef.current.getBoundingClientRect();
        const bob = prefersReduced ? 0 : Math.sin((now / 2600) * Math.PI * 2) * 6;
        const stateB: BarState = {
          x: inBarRect.left + inBarRect.width / 2,
          y: inBarRect.top + inBarRect.height / 2 + bob,
          h: inBarRect.height,
          rz: 14,
          ry: a.flipAngle + (prefersReduced ? 0 : 720 * q),
          rx: 0,
          z: 0,
          op: 1,
          sx: 1,
          sy: 1,
          shadow: 1,
        };
        state = lerpBarState(state, stateB, easeInOutSine(p1));

        if (p3 > 0 && cardPkRefs.current[flavT]) {
          const pkRect = cardPkRefs.current[flavT]!.getBoundingClientRect();
          let pokeSx = 1;
          let pokeSy = 1;
          if (a.pokeActive) {
            const pt = (now - a.pokeStart) / 500;
            if (pt >= 1) {
              a.pokeActive = false;
            } else if (pt < 0.3) {
              const kt = pt / 0.3;
              pokeSx = lerp(1, 1.06, kt);
              pokeSy = lerp(1, 0.93, kt);
            } else if (pt < 0.6) {
              const kt = (pt - 0.3) / 0.3;
              pokeSx = lerp(1.06, 0.97, kt);
              pokeSy = lerp(0.93, 1.04, kt);
            } else {
              const kt = (pt - 0.6) / 0.4;
              pokeSx = lerp(0.97, 1, kt);
              pokeSy = lerp(1.04, 1, kt);
            }
          }

          const wholeTurn = Math.round(stateB.ry / 360) * 360;
          const stateC: BarState = {
            x: pkRect.left + pkRect.width / 2,
            y: pkRect.top + pkRect.height / 2,
            h: pkRect.height,
            rz: 0,
            ry: wholeTurn + a.liveTiltX * 14,
            rx: -a.liveTiltY * 14,
            z: 30,
            op: 1,
            sx: pokeSx,
            sy: pokeSy,
            shadow: 0.7,
          };
          state = lerpBarState(state, stateC, easeInOutSine(p3));
        }
      }

      engine.updateTraveller(state, flavT, jT);
      engine.render();

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyScrollCancel);
      window.removeEventListener('pointerdown', cancelSmoothScroll);
      engine.dispose();
      engineRef.current = null;
    };
  }, [
    prefersReduced,
    stormMeta,
    activeNav,
    refreshTitleSize,
    updateNavHighlight,
    triggerFlavourChange,
    triggerStepCrossfade,
    goTo,
  ]);

  // Keyboard arrows on hero
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.body.classList.contains('locked')) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const hero = heroRef.current;
      if (!hero) return;
      const r = hero.getBoundingClientRect();
      const vh = window.innerHeight;
      if (r.bottom < r.height * 0.5 || r.top > vh * 0.5) return;
      e.preventDefault();
      if (e.key === 'ArrowRight') goTo(animRef.current.target + 1);
      else goTo(animRef.current.target - 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goTo]);

  // Hero drag & tap pointer handlers on .arc
  useEffect(() => {
    const arcEl = arcRef.current;
    if (!arcEl) return;

    let isDown = false;
    let dragging = false;
    let pointerId = -1;
    let startX = 0;
    let pos0 = 0;
    let vel = 0;
    let lastT = 0;

    const getSlotPx = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isPhone = vw < 820;
      const heroH = heroRef.current ? heroRef.current.getBoundingClientRect().height : vh;
      const u = isPhone ? Math.min(vw / 560, heroH / 980) : Math.min(vw / 1440, vh / 900);
      const xSpread = isPhone ? 1.02 : 1;
      return 245 * u * xSpread;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      isDown = true;
      dragging = false;
      pointerId = e.pointerId;
      startX = e.clientX;
      pos0 = animRef.current.pos;
      vel = 0;
      lastT = performance.now();
      animRef.current.lastInteract = performance.now();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDown) {
        if (e.pointerType === 'mouse' && engineRef.current) {
          const hit = engineRef.current.raycastBars(e.clientX, e.clientY);
          arcEl.style.cursor = hit !== null ? 'pointer' : 'grab';
        }
        return;
      }

      const dx = e.clientX - startX;
      if (!dragging && Math.abs(dx) > 6) {
        dragging = true;
        animRef.current.dragging = true;
        animRef.current.slideActive = false;
        try {
          arcEl.setPointerCapture(pointerId);
        } catch {
          // ignore
        }
        document.body.classList.add('dragging');
      }

      if (dragging) {
        const now = performance.now();
        animRef.current.lastInteract = now;
        const slotPx = Math.max(1, getSlotPx());
        const newPos = pos0 - dx / slotPx;
        const dt = Math.max(1, now - lastT);
        const instVel = (newPos - animRef.current.pos) / dt;
        vel = lerp(vel, instVel, 0.4);
        animRef.current.pos = newPos;
        lastT = now;
      }
    };

    const finishDrag = (e: PointerEvent, isCancel: boolean) => {
      if (!isDown) return;
      isDown = false;

      if (dragging) {
        dragging = false;
        animRef.current.dragging = false;
        document.body.classList.remove('dragging');
        try {
          if (arcEl.hasPointerCapture(pointerId)) {
            arcEl.releasePointerCapture(pointerId);
          }
        } catch {
          // ignore
        }

        if (isCancel && Math.abs(animRef.current.pos - Math.round(animRef.current.pos)) <= 0.02) {
          const snapped = Math.round(animRef.current.pos);
          animRef.current.pos = snapped;
          animRef.current.target = snapped;
          return;
        }

        const snapTarget = Math.round(animRef.current.pos + clamp(vel * 220, -2, 2));
        const dur = Math.max(380, 650 * Math.min(1, Math.abs(snapTarget - animRef.current.pos) + 0.35));
        goTo(snapTarget, dur, true);
      } else if (!isCancel && engineRef.current) {
        const hitJ = engineRef.current.raycastBars(e.clientX, e.clientY);
        if (hitJ !== null) {
          const k = hitJ - Math.round(animRef.current.target);
          if (k !== 0) {
            goTo(animRef.current.target + k);
          }
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => finishDrag(e, false);
    const onPointerCancel = (e: PointerEvent) => finishDrag(e, true);

    arcEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);

    return () => {
      arcEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [goTo]);

  // IntersectionObservers for Shop & Builder
  useEffect(() => {
    if (prefersReduced) return;

    const shopEl = shopRef.current;
    let shopObs: IntersectionObserver | undefined;
    if (shopEl) {
      shopObs = new IntersectionObserver(
        (entries) => {
          if (entries.some((en) => en.isIntersecting)) {
            setShopVisible(true);
            shopObs?.disconnect();
          }
        },
        { threshold: 0.18 }
      );
      shopObs.observe(shopEl);
    }

    const rangeEl = rangeRef.current;
    let rangeObs: IntersectionObserver | undefined;
    if (rangeEl) {
      rangeObs = new IntersectionObserver(
        (entries) => {
          if (entries.some((en) => en.isIntersecting)) {
            setBuilderHeadVisible(true);
            if (!builderTouchedRef.current) {
              builderTouchedRef.current = true;
              const startFlav = animRef.current.activeFlav;
              const picks = [startFlav, (startFlav + 1) % 5, (startFlav + 2) % 5];
              picks.forEach((flavIdx, slotIdx) => {
                window.setTimeout(() => {
                  setSlots((prev) => {
                    const next = [...prev];
                    next[slotIdx] = flavIdx;
                    return next;
                  });
                  setGlowColor(hexWithAlpha(FLAVOURS[flavIdx].color, 0.72));
                  setGlowPulseKey((k) => k + 1);
                }, 250 + slotIdx * 160);
              });
            }
            rangeObs?.disconnect();
          }
        },
        { threshold: 0.3 }
      );
      rangeObs.observe(rangeEl);
    }

    return () => {
      shopObs?.disconnect();
      rangeObs?.disconnect();
    };
  }, [prefersReduced]);

  // Smooth scroll helper for nav links and step icons
  const smoothScrollToY = useCallback(
    (y: number) => {
      animRef.current.smoothActive = false;
      window.scrollTo({
        top: y,
        behavior: prefersReduced ? 'auto' : 'smooth',
      });
    },
    [prefersReduced]
  );

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, id: NavSectionId) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (!el) return;
    smoothScrollToY(el.offsetTop);
  };

  const handleStepClick = (stepIdx: number) => {
    const insideEl = insideRef.current;
    if (!insideEl) return;
    const vh = window.innerHeight;
    const pMid = (stepIdx + 0.5) * 0.19;
    const targetY = insideEl.offsetTop + pMid * Math.max(1, insideEl.offsetHeight - vh);
    smoothScrollToY(targetY);
  };

  // Fly-to-cart animation
  const flyToCart = useCallback(
    (items: { rect: DOMRect; flavourIdx: number }[], onAllLanded?: () => void) => {
      if (prefersReduced || items.length === 0) {
        setCartCount((c) => c + 1);
        onAllLanded?.();
        return;
      }

      const basket = basketRef.current;
      if (!basket) {
        setCartCount((c) => c + 1);
        onAllLanded?.();
        return;
      }
      const bRect = basket.getBoundingClientRect();
      const bx = bRect.left + bRect.width / 2;
      const by = bRect.top + bRect.height / 2;

      items.forEach((item, idx) => {
        const f = FLAVOURS[item.flavourIdx];
        const css = spriteCss(f.box, 4);
        const clone = document.createElement('div');
        clone.className = 'spr';
        clone.style.position = 'fixed';
        clone.style.left = `${item.rect.left}px`;
        clone.style.top = `${item.rect.top}px`;
        clone.style.width = `${item.rect.width}px`;
        clone.style.height = `${item.rect.height}px`;
        clone.style.backgroundSize = css.backgroundSize;
        clone.style.backgroundPosition = css.backgroundPosition;
        clone.style.zIndex = '70';
        clone.style.pointerEvents = 'none';
        clone.style.filter = 'drop-shadow(0 10px 14px rgba(0,0,0,.25))';
        clone.style.transformOrigin = 'center center';
        document.body.appendChild(clone);

        const sx = item.rect.left + item.rect.width / 2;
        const sy = item.rect.top + item.rect.height / 2;
        const dx = bx - sx;
        const dy = by - sy;
        const lift = Math.min(160, 0.35 * Math.abs(dy) + 60);
        const k = Math.min(0.2, 30 / Math.max(1, item.rect.height));

        const anim = clone.animate(
          [
            {
              transform: 'translate(0px, 0px) scale(1) rotate(0deg)',
              opacity: 1,
            },
            {
              offset: 0.45,
              transform: `translate(${0.4 * dx}px, ${0.4 * dy - lift}px) scale(${0.45 + k}) rotate(-10deg)`,
              opacity: 1,
            },
            {
              transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(-18deg)`,
              opacity: 0.15,
            },
          ],
          {
            duration: 900,
            delay: idx * 120,
            easing: 'cubic-bezier(.5,0,.2,1)',
            fill: 'forwards',
          }
        );

        anim.onfinish = () => {
          clone.remove();
          basket.classList.remove('bump');
          void basket.offsetWidth;
          basket.classList.add('bump');
          if (idx === items.length - 1) {
            setCartCount((c) => c + 1);
            window.setTimeout(() => {
              const badge = badgeRef.current;
              if (badge) {
                badge.classList.remove('pop');
                void badge.offsetWidth;
                badge.classList.add('pop');
              }
            }, 0);
            onAllLanded?.();
          }
        };
      });
    },
    [prefersReduced]
  );

  // Shop card handlers
  const handleCardMouseMove = (e: React.MouseEvent<HTMLDivElement>, idx: number) => {
    if (!window.matchMedia('(pointer: fine)').matches) return;
    const card = cardRefs.current[idx];
    if (!card) return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
    const y = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
    card.classList.add('tilting');
    card.style.transform = `translateY(-8px) rotateX(${-y * 12}deg) rotateY(${x * 12}deg)`;
    if (idx === activeFlavour) {
      animRef.current.liveTiltX = x;
      animRef.current.liveTiltY = y;
    }
  };

  const handleCardMouseLeave = (idx: number) => {
    const card = cardRefs.current[idx];
    if (!card) return;
    card.classList.remove('tilting');
    card.style.transform = '';
    if (idx === activeFlavour) {
      animRef.current.liveTiltX = 0;
      animRef.current.liveTiltY = 0;
    }
  };

  const handleCardPointerDown = (idx: number) => {
    const card = cardRefs.current[idx];
    if (!card) return;
    card.style.transform = `${card.style.transform} scale(0.97)`.trim();
  };

  const handleCardPointerUp = (idx: number) => {
    const card = cardRefs.current[idx];
    if (!card) return;
    card.style.transform = card.style.transform.replace(/\s*scale\(0\.97\)/, '');
  };

  const handleCardBarClick = (e: React.MouseEvent, idx: number) => {
    e.stopPropagation();
    if (idx === activeFlavour && document.body.classList.contains('gl')) {
      animRef.current.pokeActive = true;
      animRef.current.pokeStart = performance.now();
      return;
    }
    const pk = cardPkRefs.current[idx];
    if (!pk || prefersReduced) return;
    pk.animate(
      [
        { transform: 'translateX(-50%) translateZ(30px) scale(1, 1)' },
        { offset: 0.3, transform: 'translateX(-50%) translateZ(30px) scale(1.06, 0.93)' },
        { offset: 0.6, transform: 'translateX(-50%) translateZ(30px) scale(0.97, 1.04)' },
        { transform: 'translateX(-50%) translateZ(30px) scale(1, 1)' },
      ],
      { duration: 500, easing: 'ease-out' }
    );
  };

  const handleCardAdd = (e: React.MouseEvent, idx: number) => {
    e.stopPropagation();
    const pk = cardPkRefs.current[idx];
    if (!pk) {
      setCartCount((c) => c + 1);
      return;
    }
    const rect = pk.getBoundingClientRect();
    flyToCart([{ rect, flavourIdx: idx }]);
  };

  // Builder handlers
  const handleThumbClick = (flavIdx: number) => {
    builderTouchedRef.current = true;
    setSlots((prev) => {
      const emptyIdx = prev.findIndex((s) => s === null);
      if (emptyIdx === -1) return prev;
      const next = [...prev];
      next[emptyIdx] = flavIdx;
      return next;
    });
    setGlowColor(hexWithAlpha(FLAVOURS[flavIdx].color, 0.72));
    setGlowPulseKey((k) => k + 1);
  };

  const handleSlotClear = (slotIdx: number) => {
    builderTouchedRef.current = true;
    setSlots((prev) => {
      const next = [...prev];
      next[slotIdx] = null;
      return next;
    });
    setGlowPulseKey((k) => k + 1);
  };

  const emptySlotCount = slots.filter((s) => s === null).length;
  const packFull = emptySlotCount === 0;

  const handleBuyClick = () => {
    if (!packFull || buyAdded) return;
    builderTouchedRef.current = true;

    const flightItems: { rect: DOMRect; flavourIdx: number }[] = [];
    slots.forEach((flavIdx, slotIdx) => {
      const el = slotBarRefs.current[slotIdx];
      if (flavIdx !== null && el) {
        flightItems.push({ rect: el.getBoundingClientRect(), flavourIdx: flavIdx });
      }
    });

    flyToCart(flightItems);

    window.setTimeout(() => {
      setSlots([null, null, null]);
      setBuyAdded(true);
      window.setTimeout(() => {
        setBuyAdded(false);
      }, 1600);
    }, 60);
  };

  // Section 2 display headline
  const currentInsideStep = INSIDE_STEPS[insideDisplayStep];
  const insideHeadLines =
    insideDisplayStep === 3
      ? FLAVOURS[insideDisplayFlav].name.toUpperCase().split(' ')
      : currentInsideStep.headLines!;
  const hasLongWord =
    insideDisplayStep === 3 && insideHeadLines.some((w) => w.length > 9);

  // Split hero title into words & characters
  const titleWords = titleText.toUpperCase().split(' ');

  return (
    <>
      {/* Intro Layer */}
      {!introGone && (
        <div id="intro" className={introCream ? 'cream' : ''}>
          <video
            ref={videoRef}
            src={INTRO_VIDEO_URL}
            muted
            playsInline
            preload="auto"
          />
          <button
            id="skip"
            type="button"
            onClick={enterHero}
            aria-label="Skip intro"
          >
            Skip intro
          </button>
          <div id="stamp" className={stampOn ? 'on' : ''}>
            <BrandMark className="mark" />
            <span className="word">STRIDE</span>
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav
        id="nav"
        className={[
          heroEntered ? 'in' : '',
          navTone === 'light' ? 'light' : '',
          navTone === 'dark' ? 'dark' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-label="Primary"
      >
        <a
          href="#flavors"
          className="brand"
          onClick={(e) => handleNavClick(e, 'flavors')}
        >
          <BrandMark className="brand-mark" />
          <span className="brand-word">STRIDE</span>
        </a>

        <div className="nav-pill" ref={navPillRef}>
          <div className="hl" ref={navHlRef} />
          {(
            [
              ['flavors', 'Flavors'],
              ['inside', 'Inside'],
              ['shop', 'Shop'],
              ['range', 'Range'],
            ] as [NavSectionId, string][]
          ).map(([id, label]) => (
            <a
              key={id}
              ref={(el) => {
                navLinkRefs.current[id] = el;
              }}
              href={`#${id}`}
              className={activeNav === id ? 'active' : ''}
              onClick={(e) => handleNavClick(e, id)}
            >
              {label}
            </a>
          ))}
        </div>

        <div className="nav-right">
          <button
            type="button"
            className="nav-chip nav-off"
            onClick={() => {
              const rangeEl = rangeRef.current;
              if (rangeEl) smoothScrollToY(rangeEl.offsetTop);
              showToast('Save $1.49 when you build a 3-pack');
            }}
          >
            % OFF
          </button>

          <button
            ref={basketRef}
            type="button"
            className="nav-chip nav-basket"
            aria-label={`Basket, ${cartCount} item${cartCount === 1 ? '' : 's'}`}
            onClick={() => {
              if (cartCount === 0) {
                const shopEl = shopRef.current;
                if (shopEl) smoothScrollToY(shopEl.offsetTop);
                showToast('Your basket is empty — pick a bar below');
              } else {
                showToast(
                  `${cartCount} item${cartCount === 1 ? '' : 's'} in your basket`
                );
              }
            }}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 10h14l-1.5 9h-11L5 10Z" />
              <path d="M9 10V7a3 3 0 0 1 6 0v3" />
            </svg>
            {cartCount > 0 && (
              <span ref={badgeRef} className="cart-badge">
                {cartCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className="nav-cta"
            onClick={() => {
              const rangeEl = rangeRef.current;
              if (rangeEl) smoothScrollToY(rangeEl.offsetTop);
              showToast('First dibs unlocked — build your 3-pack');
            }}
          >
            First dibs
          </button>
        </div>
      </nav>

      {/* Section 1: Hero Carousel */}
      <section id="flavors" ref={heroRef}>
        <div className="reveal" ref={revealRef} />
        <div className={`rings ${heroEntered ? 'in' : ''}`} />

        <div className="bits" aria-hidden="true">
          {HERO_BITS.map((b, i) => {
            const bitBox = BITS[b.bit];
            const css = spriteCss(bitBox, 0);
            const aspect = bitBox[3] / bitBox[2];
            return (
              <div
                key={i}
                ref={(el) => {
                  bitRefs.current[i] = el;
                }}
                className={`bit spr ${b.hideOnPhone ? 'bit-phone-hide' : ''}`}
                style={{
                  left: `${b.xFrac * 100}%`,
                  top: `${b.yFrac * 100}%`,
                  width: `calc(${b.sizeU} * var(--bit-mult) * var(--u))`,
                  height: `calc(${b.sizeU * aspect} * var(--bit-mult) * var(--u))`,
                  transform: `translate(-50%, -50%) rotate(${b.rotDeg}deg)`,
                  backgroundSize: css.backgroundSize,
                  backgroundPosition: css.backgroundPosition,
                }}
              />
            );
          })}
        </div>

        <div className="arc" ref={arcRef} />

        <button
          id="play"
          type="button"
          className={heroEntered ? 'in' : ''}
          aria-label="Next flavour"
          onClick={() => goTo(animRef.current.target + 1)}
        >
          <svg
            viewBox="0 0 18 18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 9h11.5" />
            <path d="M10 4.5 14.8 9 10 13.5" />
          </svg>
        </button>

        <h1
          id="title"
          ref={titleRef}
          className="disp"
          aria-live="polite"
          style={{ fontSize: titleFontSize }}
        >
          <span
            ref={titleOutRef}
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              opacity: 0,
            }}
          />
          <span ref={titleInRef}>
            {titleWords.map((word, wIdx) => (
              <span key={`${titleText}-${wIdx}`} className="word-wrap">
                {Array.from(word).map((ch, cIdx) => (
                  <span key={cIdx} className="ch">
                    {ch}
                  </span>
                ))}
              </span>
            ))}
          </span>
        </h1>

        <div
          id="count"
          ref={countRef}
          className={`disp ${heroEntered ? 'in' : ''}`}
          aria-hidden="true"
        >
          {countText}
        </div>

        <button
          id="auto"
          type="button"
          className={heroEntered ? 'in' : ''}
          aria-pressed={autoplay}
          onClick={() => {
            setAutoplay((prev) => {
              const next = !prev;
              animRef.current.autoplay = next;
              animRef.current.lastInteract = performance.now();
              return next;
            });
          }}
        >
          <span className="auto-ring">
            {autoplay ? (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">
                <rect x="2" y="1.5" width="2" height="7" rx="1" />
                <rect x="6" y="1.5" width="2" height="7" rx="1" />
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">
                <path d="M2.5 1.7 8.2 5 2.5 8.3V1.7Z" />
              </svg>
            )}
          </span>
          <span>AUTOPLAY</span>
        </button>
      </section>

      {/* Section 2: Pinned Inside */}
      <section id="inside" ref={insideRef}>
        <div className="pin">
          <div className="in-dark" ref={inPinDarkRef} />
          <div className="in-frame" ref={inBackFrameRef}>
            <div className="in-num disp" ref={inNumRef} aria-hidden="true">
              {INSIDE_STEPS[insideDisplayStep].num}
            </div>
            <div id="inBar" ref={inBarRef} />
          </div>
        </div>
      </section>

      {/* Section 2 Front Layer (above #gl canvas) */}
      <div id="inFront" ref={inFrontRef}>
        <div className="in-frame" ref={inFrontFrameRef}>
          <h2
            ref={inHeadRef}
            className={`in-head disp ${hasLongWord ? 'long-word' : ''}`}
          >
            {insideHeadLines.map((line, i) => (
              <React.Fragment key={i}>
                {i > 0 && <br />}
                {line}
              </React.Fragment>
            ))}
          </h2>

          <div className="in-icons" role="tablist" aria-label="Inside steps">
            {INSIDE_STEPS.map((st, idx) => (
              <button
                key={st.num}
                type="button"
                role="tab"
                aria-selected={insideStep === idx}
                aria-label={`Step ${st.num}`}
                className={insideStep === idx ? 'active' : ''}
                onClick={() => handleStepClick(idx)}
              >
                <StepIcon index={idx} />
              </button>
            ))}
          </div>

          <p className="in-cap" ref={inCapRef}>
            {INSIDE_STEPS[insideDisplayStep].capLines[0]}
            <br />
            {INSIDE_STEPS[insideDisplayStep].capLines[1]}
          </p>
        </div>

        <div className="storm" aria-hidden="true">
          {stormMeta.map((_, i) => (
            <div
              key={i}
              ref={(el) => {
                stormPieceRefs.current[i] = el;
              }}
              className="storm-piece spr"
            />
          ))}
        </div>
      </div>

      {/* Section 3: Grab a bag */}
      <section id="shop" ref={shopRef}>
        <h2 className={`shop-head disp ${shopVisible ? 'head-on' : ''}`}>
          <span className="reveal-line">
            <span>GRAB</span>
          </span>
          <span className="reveal-line">
            <span>A BAG</span>
          </span>
        </h2>

        <p className={`shop-cap ${shopVisible ? 'on' : ''}`}>
          Five bold flavours. Same
          <br />
          real ingredients. Pick your
          <br />
          favourite (or try them all).
        </p>

        <div className="cards" ref={cardsContainerRef}>
          {FLAVOURS.map((f, idx) => {
            const css = spriteCss(f.box, 4);
            const isLive = idx === activeFlavour;
            return (
              <div
                key={f.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                className={`card ${shopVisible ? 'on' : ''} ${isLive ? 'live' : ''}`}
                style={{
                  background: f.color,
                  transitionDelay: shopVisible ? `${idx * 80}ms` : '0ms',
                }}
                onMouseMove={(e) => handleCardMouseMove(e, idx)}
                onMouseLeave={() => handleCardMouseLeave(idx)}
                onPointerDown={() => handleCardPointerDown(idx)}
                onPointerUp={() => handleCardPointerUp(idx)}
                onPointerCancel={() => handleCardPointerUp(idx)}
              >
                <h3 className="card-name disp">
                  {f.lines[0]}
                  <br />
                  {f.lines[1]}
                </h3>

                <div
                  ref={(el) => {
                    cardPkRefs.current[idx] = el;
                  }}
                  className="pk spr"
                  style={{
                    backgroundSize: css.backgroundSize,
                    backgroundPosition: css.backgroundPosition,
                  }}
                  onClick={(e) => handleCardBarClick(e, idx)}
                />

                <button
                  type="button"
                  className="add-btn"
                  aria-label={`Add a bag of ${f.name} to the cart`}
                  onClick={(e) => handleCardAdd(e, idx)}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 18 18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M9 3.5v11M3.5 9h11" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 4: Build your 3 pack */}
      <section id="range" ref={rangeRef}>
        <h2 className={`range-head disp ${builderHeadVisible ? 'head-on' : ''}`}>
          <span className="reveal-line">
            <span>BUILD YOUR</span>
          </span>
          <span className="reveal-line">
            <span>
              <span className="num-box">3</span> PACK &amp;
            </span>
          </span>
          <span className="reveal-line">
            <span>SAVE $1.49</span>
          </span>
        </h2>

        <div
          className="glow-wrap"
          style={{ '--g': glowColor } as React.CSSProperties}
        >
          <div key={glowPulseKey} className="glow pulse" />
          {[0, 1, 2].map((slotIdx) => {
            const flavIdx = slots[slotIdx];
            const isFilled = flavIdx !== null;
            const css = isFilled ? spriteCss(FLAVOURS[flavIdx].box, 4) : undefined;
            return (
              <div
                key={slotIdx}
                className={`slot slot-${slotIdx} ${isFilled ? 'filled' : ''}`}
              >
                {isFilled && (
                  <div
                    ref={(el) => {
                      slotBarRefs.current[slotIdx] = el;
                    }}
                    className="slot-bar spr"
                    style={css}
                  />
                )}
                <button
                  type="button"
                  className="slot-x"
                  aria-label={
                    isFilled
                      ? `Remove ${FLAVOURS[flavIdx].name} from slot ${slotIdx + 1}`
                      : `Empty slot ${slotIdx + 1}`
                  }
                  onClick={() => {
                    if (isFilled) handleSlotClear(slotIdx);
                  }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M4 4l8 8M12 4l-8 8" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>

        <div className="thumbs">
          {FLAVOURS.map((f, idx) => {
            const css = spriteCss(f.box, 4);
            const countInPack = slots.filter((s) => s === idx).length;
            return (
              <button
                key={f.id}
                type="button"
                className="thumb"
                onClick={() => handleThumbClick(idx)}
                aria-label={`Add ${f.name} to 3 pack`}
              >
                <span className="thumb-sq" style={{ background: f.color }}>
                  <span className="thumb-pk spr" style={css} />
                </span>
                <span className="thumb-lbl">{f.name}</span>
                <span className={`thumb-ring ${countInPack > 0 ? 'on' : ''}`}>
                  {countInPack === 1 ? '✓' : countInPack > 1 ? countInPack : ''}
                </span>
              </button>
            );
          })}
        </div>

        <button
          id="buy"
          type="button"
          disabled={!packFull && !buyAdded}
          className={buyAdded ? 'added' : ''}
          onClick={handleBuyClick}
        >
          {buyAdded ? (
            <span>Added to cart</span>
          ) : packFull ? (
            <>
              <span>Add 3 pack</span>
              <span className="price">$7.48</span>
            </>
          ) : (
            <>
              <span>
                Pick {emptySlotCount} more
              </span>
              <span className="price">$7.48</span>
            </>
          )}
        </button>
      </section>

      <div className={`stride-toast ${toastMsg ? 'show' : ''}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </>
  );
}

function lerpBarState(a: BarState, b: BarState, t: number): BarState {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    h: lerp(a.h, b.h, t),
    rz: lerp(a.rz, b.rz, t),
    ry: lerp(a.ry, b.ry, t),
    rx: lerp(a.rx, b.rx, t),
    z: lerp(a.z, b.z, t),
    op: lerp(a.op, b.op, t),
    sx: lerp(a.sx, b.sx, t),
    sy: lerp(a.sy, b.sy, t),
    shadow: lerp(a.shadow, b.shadow, t),
  };
}
