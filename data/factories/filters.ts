/** Keys the filter tests press on a price slider handle. */
export const SLIDER_KEYS = {
  left: 'ArrowLeft',
  end: 'End',
  home: 'Home',
} as const;

export type SliderKey = (typeof SLIDER_KEYS)[keyof typeof SLIDER_KEYS];
