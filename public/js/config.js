// Same-origin by default (Worker routed at /api/* on the same domain). Override for split-origin setups:
// <script>window.PN_API = 'https://api.example.com/api'</script> before the module scripts.
export const API = window.PN_API || '/api';
export const SITE_NAME = 'PatternNest';
export const CURRENCY = 'PKR';
export const PAGE_SIZE = 12;
