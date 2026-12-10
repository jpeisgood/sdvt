import { h, Fragment } from 'preact';
import htm from 'htm';

export const html = htm.bind(h);
export { Fragment };

/** 조건부 class 이름 합치기 */
export const cx = (...names) => names.filter(Boolean).join(' ');
