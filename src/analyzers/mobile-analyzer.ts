import * as cheerio from 'cheerio';

export interface MobileAnalysisResult {
  hasViewportMeta: boolean;
  viewportContent: string | null;
  isResponsive: boolean;
  hasFixedWidth: boolean;
  hasMobileStylesheet: boolean;
  usesFlexbox: boolean;
  usesGrid: boolean;
  hasTouchIcons: boolean;
  estimatedMobileFriendly: boolean;
}

export function analyzeMobile(html: string): MobileAnalysisResult {
  const $ = cheerio.load(html);

  // Viewport meta tag
  const viewportMeta = $('meta[name="viewport"]').attr('content') ?? null;
  const hasViewportMeta = !!viewportMeta;

  // Check if viewport is properly configured
  const isResponsive = hasViewportMeta &&
    viewportMeta.includes('width=device-width') &&
    (viewportMeta.includes('initial-scale=1') || viewportMeta.includes('initial-scale=1.0'));

  // Check for fixed width in meta
  const hasFixedWidth = hasViewportMeta && /width=\d+/.test(viewportMeta) && !viewportMeta.includes('device-width');

  // Check for mobile-specific stylesheets
  let hasMobileStylesheet = false;
  $('link[rel="stylesheet"]').each((_, el) => {
    const media = $(el).attr('media') ?? '';
    if (media.includes('mobile') || media.includes('max-width') || media.includes('max-device-width')) {
      hasMobileStylesheet = true;
    }
  });

  // Check inline styles and style tags for flexbox/grid
  let usesFlexbox = false;
  let usesGrid = false;
  const styleContent = $('style').map((_, el) => $(el).html()).get().join(' ');
  const inlineStyles = $('[style]').map((_, el) => $(el).attr('style') ?? '').get().join(' ');
  const allStyles = styleContent + inlineStyles;

  if (allStyles.includes('display:flex') || allStyles.includes('display: flex') ||
    allStyles.includes('flex-wrap') || allStyles.includes('flexbox')) {
    usesFlexbox = true;
  }
  if (allStyles.includes('display:grid') || allStyles.includes('display: grid') ||
    allStyles.includes('grid-template')) {
    usesGrid = true;
  }

  // Check for media queries in style tags
  if (allStyles.includes('@media') && (allStyles.includes('max-width') || allStyles.includes('min-width'))) {
    hasMobileStylesheet = true;
  }

  // Touch icons
  const hasTouchIcons = $('link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]').length > 0;

  // Overall mobile-friendly estimate
  const estimatedMobileFriendly = isResponsive && !hasFixedWidth;

  return {
    hasViewportMeta,
    viewportContent: viewportMeta,
    isResponsive,
    hasFixedWidth,
    hasMobileStylesheet,
    usesFlexbox,
    usesGrid,
    hasTouchIcons,
    estimatedMobileFriendly,
  };
}
