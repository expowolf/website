import * as cheerio from 'cheerio';

export interface TechDetectionResult {
  cms: string | null;
  framework: string | null;
  isOutdated: boolean;
  outdatedReasons: string[];
  technologies: string[];
  serverSoftware: string | null;
  usesTableLayout: boolean;
  usesFontTags: boolean;
  usesFrames: boolean;
  usesFlash: boolean;
  hasJquery: boolean;
  jqueryVersion: string | null;
  hasWordpress: boolean;
  wordpressVersion: string | null;
  hasWix: boolean;
  hasSquarespace: boolean;
  hasWeebly: boolean;
  hasShopify: boolean;
  hasDrupal: boolean;
  hasJoomla: boolean;
  phpVersion: string | null;
}

export function detectTechnologies(
  html: string,
  headers: Record<string, string> = {}
): TechDetectionResult {
  const $ = cheerio.load(html);
  const lowerHtml = html.toLowerCase();

  const technologies: string[] = [];
  const outdatedReasons: string[] = [];

  // Server software from headers
  const serverSoftware = headers['server'] ?? headers['x-powered-by'] ?? null;
  if (serverSoftware) technologies.push(serverSoftware);

  // PHP version
  let phpVersion: string | null = null;
  const phpHeader = headers['x-powered-by'] ?? '';
  const phpMatch = phpHeader.match(/PHP\/([\d.]+)/i);
  if (phpMatch) {
    phpVersion = phpMatch[1];
    technologies.push(`PHP ${phpVersion}`);
    const [major, minor] = phpVersion.split('.').map(Number);
    if (major < 8 || (major === 8 && (minor ?? 0) < 1)) {
      outdatedReasons.push(`Outdated PHP version: ${phpVersion}`);
    }
  }

  // WordPress detection
  const hasWordpress =
    lowerHtml.includes('/wp-content/') ||
    lowerHtml.includes('/wp-includes/') ||
    lowerHtml.includes('wordpress') ||
    !!$('meta[name="generator"][content*="WordPress"]').length;

  let wordpressVersion: string | null = null;
  if (hasWordpress) {
    technologies.push('WordPress');
    const wpMeta = $('meta[name="generator"]').attr('content') ?? '';
    const wpMatch = wpMeta.match(/WordPress ([\d.]+)/i);
    if (wpMatch) {
      wordpressVersion = wpMatch[1];
      // Check if old WP
      const [major] = wordpressVersion.split('.').map(Number);
      if (major < 6) {
        outdatedReasons.push(`Outdated WordPress: ${wordpressVersion}`);
      }
    }
  }

  // Wix
  const hasWix =
    lowerHtml.includes('wix.com') ||
    lowerHtml.includes('wixsite.com') ||
    lowerHtml.includes('wix-code') ||
    !!headers['x-wix-request-id'];
  if (hasWix) technologies.push('Wix');

  // Squarespace
  const hasSquarespace =
    lowerHtml.includes('squarespace.com') ||
    lowerHtml.includes('squarespace') ||
    !!$('meta[name="generator"][content*="Squarespace"]').length;
  if (hasSquarespace) technologies.push('Squarespace');

  // Weebly
  const hasWeebly =
    lowerHtml.includes('weebly.com') ||
    lowerHtml.includes('weebly') ||
    !!$('meta[name="generator"][content*="Weebly"]').length;
  if (hasWeebly) technologies.push('Weebly');

  // Shopify
  const hasShopify =
    lowerHtml.includes('shopify.com') ||
    lowerHtml.includes('cdn.shopify') ||
    !!headers['x-shopid'];
  if (hasShopify) technologies.push('Shopify');

  // Drupal
  const hasDrupal =
    lowerHtml.includes('/sites/default/files/') ||
    lowerHtml.includes('drupal') ||
    !!$('meta[name="generator"][content*="Drupal"]').length;
  if (hasDrupal) technologies.push('Drupal');

  // Joomla
  const hasJoomla =
    lowerHtml.includes('/media/jui/') ||
    lowerHtml.includes('joomla') ||
    !!$('meta[name="generator"][content*="Joomla"]').length;
  if (hasJoomla) technologies.push('Joomla');

  // jQuery
  let hasJquery = false;
  let jqueryVersion: string | null = null;
  $('script[src*="jquery"]').each((_, el) => {
    hasJquery = true;
    const src = $(el).attr('src') ?? '';
    const jqMatch = src.match(/jquery[.-]?(\d+\.\d+[\d.]*)/i);
    if (jqMatch && !jqueryVersion) jqueryVersion = jqMatch[1];
  });
  if (lowerHtml.includes('jquery')) hasJquery = true;
  if (hasJquery) {
    technologies.push(jqueryVersion ? `jQuery ${jqueryVersion}` : 'jQuery');
    if (jqueryVersion !== null) {
      const [major] = (jqueryVersion as string).split('.').map(Number);
      if (major < 3) {
        outdatedReasons.push(`Outdated jQuery: ${jqueryVersion}`);
      }
    }
  }

  // Table layout detection (old technique)
  const tableCount = $('table').length;
  const tdWithWidth = $('td[width], td[height], table[cellpadding], table[cellspacing], table[border]').length;
  const usesTableLayout = tableCount > 2 && tdWithWidth > 0;
  if (usesTableLayout) {
    outdatedReasons.push('Uses HTML table-based layout (pre-CSS era)');
  }

  // Font tags (very old)
  const usesFontTags = $('font').length > 5;
  if (usesFontTags) {
    outdatedReasons.push('Uses <font> tags (HTML 3.x era)');
  }

  // Frames
  const usesFrames = $('frame, frameset, noframes').length > 0;
  if (usesFrames) {
    outdatedReasons.push('Uses HTML frames (deprecated)');
  }

  // Flash
  const usesFlash =
    $('object[classid*="ShockwaveFlash"], embed[type*="flash"], embed[src*=".swf"]').length > 0 ||
    lowerHtml.includes('.swf');
  if (usesFlash) {
    outdatedReasons.push('Uses Adobe Flash (EOL since 2020)');
  }

  // Determine primary CMS
  let cms: string | null = null;
  if (hasWordpress) cms = 'WordPress';
  else if (hasWix) cms = 'Wix';
  else if (hasSquarespace) cms = 'Squarespace';
  else if (hasWeebly) cms = 'Weebly';
  else if (hasShopify) cms = 'Shopify';
  else if (hasDrupal) cms = 'Drupal';
  else if (hasJoomla) cms = 'Joomla';

  // Framework detection
  let framework: string | null = null;
  if (lowerHtml.includes('react') || lowerHtml.includes('__react')) framework = 'React';
  else if (lowerHtml.includes('vue.js') || lowerHtml.includes('__vue')) framework = 'Vue.js';
  else if (lowerHtml.includes('angular')) framework = 'Angular';
  else if (lowerHtml.includes('next.js') || lowerHtml.includes('__next')) framework = 'Next.js';
  if (framework) technologies.push(framework);

  const isOutdated = outdatedReasons.length > 0;

  return {
    cms,
    framework,
    isOutdated,
    outdatedReasons,
    technologies: [...new Set(technologies)],
    serverSoftware,
    usesTableLayout,
    usesFontTags,
    usesFrames,
    usesFlash,
    hasJquery,
    jqueryVersion,
    hasWordpress,
    wordpressVersion,
    hasWix,
    hasSquarespace,
    hasWeebly,
    hasShopify,
    hasDrupal,
    hasJoomla,
    phpVersion,
  };
}
