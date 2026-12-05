import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  VIDEOS, groupBySeries, latestVideo, formatVideoDate, spokenDuration, fieldNoteLabel, type VideoData,
} from './videos';

const root = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));

const sample: VideoData = {
  channel: { name: 'c', url: 'https://www.youtube.com/@c' },
  series: [
    { key: 'old', title: 'Old series' },
    { key: 'new', title: 'New series' },
    { key: 'empty', title: 'No videos yet' },
  ],
  videos: [
    { id: 'a1', title: 'A1', series: 'old', publishedAt: '2026-11-01T10:00:00Z', duration: '5:00', learn: 'x', poster: '/p.png' },
    { id: 'b1', title: 'B1', series: 'new', publishedAt: '2026-11-10T10:00:00Z', duration: '5:00', learn: 'x', poster: '/p.png' },
    { id: 'a2', title: 'A2', series: 'old', publishedAt: '2026-11-20T10:00:00Z', duration: '5:00', learn: 'x', poster: '/p.png' },
  ],
};

describe('groupBySeries', () => {
  it('orders series by their newest video and videos newest first; drops empty series', () => {
    const groups = groupBySeries(sample);
    expect(groups.map((g) => g.series.key)).toEqual(['old', 'new']);
    expect(groups[0].videos.map((v) => v.id)).toEqual(['a2', 'a1']);
  });

  it('picks the newest video overall', () => {
    expect(latestVideo(sample)!.id).toBe('a2');
  });
});

describe('formatting', () => {
  it('formats dates in UTC', () => {
    expect(formatVideoDate('2026-12-05T02:47:33Z')).toBe('Dec 5, 2026');
    expect(formatVideoDate('2026-11-30T23:59:00Z')).toBe('Nov 30, 2026');
  });

  it('spells a duration out for screen readers', () => {
    expect(spokenDuration('9:30')).toBe('9 minutes 30 seconds');
    expect(spokenDuration('1:01')).toBe('1 minute 1 second');
    expect(spokenDuration('17:00')).toBe('17 minutes');
  });

  it('labels a field note by its number', () => {
    expect(fieldNoteLabel('011-claude-code-vs-codex-vs-antigravity')).toBe('FN-011');
  });
});

describe('src/data/videos.json', () => {
  const keys = new Set(VIDEOS.series.map((s) => s.key));

  it('has unique video ids and series keys', () => {
    expect(new Set(VIDEOS.videos.map((v) => v.id)).size).toBe(VIDEOS.videos.length);
    expect(keys.size).toBe(VIDEOS.series.length);
  });

  it('puts every video in a known series, with a real date and an m:ss length', () => {
    for (const v of VIDEOS.videos) {
      expect(keys.has(v.series), `${v.id} series ${v.series}`).toBe(true);
      expect(Number.isNaN(Date.parse(v.publishedAt)), `${v.id} date`).toBe(false);
      expect(v.publishedAt, `${v.id} date is UTC`).toMatch(/Z$/);
      expect(v.duration, `${v.id} duration`).toMatch(/^\d{1,2}:[0-5]\d$/);
      expect(v.title, `${v.id} title is trimmed`).toBe(v.title.trim().replace(/\s{2,}/g, ' '));
    }
  });

  it('has a local poster PNG with a .webp sibling for every video', () => {
    for (const v of VIDEOS.videos) {
      expect(v.poster, `${v.id} poster`).toMatch(/^\/assets\/video\/[a-z0-9-]+\.png$/);
      expect(existsSync(root(`public${v.poster}`)), `${v.poster}`).toBe(true);
      expect(existsSync(root(`public${v.poster.replace(/\.png$/, '.webp')}`)), `${v.poster} webp`).toBe(true);
    }
  });

  it('links only to field notes that exist', () => {
    for (const v of VIDEOS.videos.filter((x) => x.fieldNote)) {
      expect(existsSync(root(`src/content/fieldNotes/${v.fieldNote}.mdx`)), `${v.id} -> ${v.fieldNote}`).toBe(true);
    }
  });

  it('uses no dashes the house style forbids', () => {
    const text = JSON.stringify(VIDEOS);
    expect(text).not.toMatch(/[\u2013\u2014]/);
  });
});
