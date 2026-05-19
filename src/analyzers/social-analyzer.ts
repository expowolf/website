import * as cheerio from 'cheerio';

export interface SocialProfile {
  platform: string;
  url: string;
}

export interface SocialAnalysisResult {
  profiles: SocialProfile[];
  hasFacebook: boolean;
  hasInstagram: boolean;
  hasTwitter: boolean;
  hasLinkedin: boolean;
  hasYoutube: boolean;
  hasTiktok: boolean;
  hasPinterest: boolean;
  hasYelp: boolean;
  hasGoogleBusiness: boolean;
  totalPlatforms: number;
  hasSocialPresence: boolean;
}

const SOCIAL_PATTERNS: Array<{ platform: string; patterns: RegExp[] }> = [
  {
    platform: 'facebook',
    patterns: [/facebook\.com\/(?!sharer|share|dialog|plugins)[\w.]+/i],
  },
  {
    platform: 'instagram',
    patterns: [/instagram\.com\/[\w.]+/i],
  },
  {
    platform: 'twitter',
    patterns: [/twitter\.com\/[\w]+/i, /x\.com\/[\w]+/i],
  },
  {
    platform: 'linkedin',
    patterns: [/linkedin\.com\/(?:company|in)\/[\w-]+/i],
  },
  {
    platform: 'youtube',
    patterns: [/youtube\.com\/(?:channel|user|c)\/[\w-]+/i, /youtube\.com\/@[\w-]+/i],
  },
  {
    platform: 'tiktok',
    patterns: [/tiktok\.com\/@[\w.]+/i],
  },
  {
    platform: 'pinterest',
    patterns: [/pinterest\.com\/[\w]+/i],
  },
  {
    platform: 'yelp',
    patterns: [/yelp\.com\/biz\/[\w-]+/i],
  },
  {
    platform: 'google_business',
    patterns: [/maps\.google\.com/i, /business\.google\.com/i, /g\.page\//i],
  },
];

export function analyzeSocial(html: string): SocialAnalysisResult {
  const $ = cheerio.load(html);
  const profiles: SocialProfile[] = [];
  const foundPlatforms = new Set<string>();

  // Collect all hrefs
  const hrefs: string[] = [];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (href) hrefs.push(href);
  });

  // Also check meta og:see_also and other social meta
  $('meta[property*="social"], meta[name*="social"]').each((_, el) => {
    const content = $(el).attr('content');
    if (content) hrefs.push(content);
  });

  // Check all links against social patterns
  for (const href of hrefs) {
    for (const { platform, patterns } of SOCIAL_PATTERNS) {
      if (foundPlatforms.has(platform)) continue;
      for (const pattern of patterns) {
        if (pattern.test(href)) {
          profiles.push({ platform, url: href });
          foundPlatforms.add(platform);
          break;
        }
      }
    }
  }

  // Also scan full HTML text for social links (some sites embed them in scripts)
  for (const { platform, patterns } of SOCIAL_PATTERNS) {
    if (foundPlatforms.has(platform)) continue;
    for (const pattern of patterns) {
      if (pattern.test(html)) {
        const match = html.match(pattern);
        if (match) {
          profiles.push({ platform, url: match[0] });
          foundPlatforms.add(platform);
          break;
        }
      }
    }
  }

  return {
    profiles,
    hasFacebook: foundPlatforms.has('facebook'),
    hasInstagram: foundPlatforms.has('instagram'),
    hasTwitter: foundPlatforms.has('twitter'),
    hasLinkedin: foundPlatforms.has('linkedin'),
    hasYoutube: foundPlatforms.has('youtube'),
    hasTiktok: foundPlatforms.has('tiktok'),
    hasPinterest: foundPlatforms.has('pinterest'),
    hasYelp: foundPlatforms.has('yelp'),
    hasGoogleBusiness: foundPlatforms.has('google_business'),
    totalPlatforms: foundPlatforms.size,
    hasSocialPresence: foundPlatforms.size > 0,
  };
}
