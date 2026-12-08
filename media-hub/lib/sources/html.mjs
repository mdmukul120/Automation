// HTML source adapter: re-exports the generic crawler so both source types can
// be selected through ./index.mjs.
export { crawlDetail, crawlSection, discoverSections, siteBase } from '../crawler.mjs';
