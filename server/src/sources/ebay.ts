import type { HttpFetch } from '../connectors/types.js';
import { parseListing } from './listingParser.js';
import type { OfferInput, PriceSource, PriceSourceDefinition, TitleQuery } from './types.js';

const API = 'https://api.ebay.com';
const TOKEN_URL = `${API}/identity/v1/oauth2/token`;
const SEARCH_URL = `${API}/buy/browse/v1/item_summary/search`;

export const EBAY_MARKETPLACES: Record<string, string> = {
  US: 'EBAY_US', GB: 'EBAY_GB', CA: 'EBAY_CA', AU: 'EBAY_AU', DE: 'EBAY_DE',
};

/** Browse API category ids per marketplace. Only US (617, "DVDs & Blu-ray Discs") is verified. */
const EBAY_CATEGORIES: Record<string, string> = {
  US: '617',
  GB: '617', // TODO verify
  CA: '617', // TODO verify
  AU: '617', // TODO verify
  DE: '617', // TODO verify
};

interface EbayMoney {
  value?: string;
  currency?: string;
}
interface EbayItem {
  title?: string;
  itemWebUrl?: string;
  condition?: string;
  conditionId?: string;
  price?: EbayMoney;
  shippingOptions?: { shippingCost?: EbayMoney }[];
}

/** eBay condition ids 1000-1999 are the New family (New, New other, New with defects); "Like New" (2750) is used. */
export function ebayCondition(item: { condition?: string; conditionId?: string }): 'new' | 'used' {
  const id = Number(item.conditionId);
  if (Number.isFinite(id) && id > 0) return id >= 1000 && id < 2000 ? 'new' : 'used';
  return /^(brand )?new\b/i.test(item.condition ?? '') ? 'new' : 'used';
}

function create(config: Record<string, string>, http: HttpFetch): PriceSource {
  let token: { value: string; expiresAt: number } | null = null;

  async function getToken(): Promise<string> {
    if (token && Date.now() < token.expiresAt) return token.value;
    const basic = Buffer.from(`${config['clientId']}:${config['clientSecret']}`).toString('base64');
    const res = await http(TOKEN_URL, {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        scope: 'https://api.ebay.com/oauth/api_scope',
      }).toString(),
    });
    if (!res.ok) throw new Error(`eBay returned HTTP ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in - 60) * 1000 };
    return token.value;
  }

  return {
    async test() {
      await getToken();
    },
    async search(q: TitleQuery): Promise<OfferInput[]> {
      const country = q.market.country;
      const marketplace = EBAY_MARKETPLACES[country];
      if (!marketplace) throw new Error(`eBay does not support market ${country}`);
      const params = new URLSearchParams({
        q: q.title,
        category_ids: EBAY_CATEGORIES[country]!,
        filter: `buyingOptions:{FIXED_PRICE},deliveryCountry:${country}`,
        limit: '50',
      });
      const res = await http(`${SEARCH_URL}?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${await getToken()}`,
          'X-EBAY-C-MARKETPLACE-ID': marketplace,
        },
      });
      if (!res.ok) throw new Error(`eBay returned HTTP ${res.status}`);
      const body = (await res.json()) as { itemSummaries?: EbayItem[] };

      const out: OfferInput[] = [];
      for (const item of body.itemSummaries ?? []) {
        const price = Number(item.price?.value);
        const currency = item.price?.currency;
        if (!item.title || !item.itemWebUrl || !currency || !Number.isFinite(price) || price <= 0) continue;
        const parsed = parseListing(item.title, q, q.market.language);
        if (!parsed) continue;
        const ship = item.shippingOptions?.[0]?.shippingCost;
        const shipping =
          ship?.value !== undefined && ship.currency === currency && Number.isFinite(Number(ship.value))
            ? Number(ship.value)
            : 0;
        out.push({
          store: 'eBay',
          listingTitle: item.title,
          format: parsed.format,
          condition: ebayCondition(item),
          priceMinor: Math.round((price + shipping) * 100),
          currency,
          url: item.itemWebUrl,
          coverage: parsed.coverage,
          confidence: parsed.confidence,
        });
      }
      return out;
    },
  };
}

export const ebaySource: PriceSourceDefinition = {
  type: 'ebay',
  label: 'eBay',
  kinds: ['physical'],
  supportedCountries: Object.keys(EBAY_MARKETPLACES),
  configFields: [
    { key: 'clientId', label: 'Client ID (App ID)', secret: true, required: true },
    { key: 'clientSecret', label: 'Client Secret (Cert ID)', secret: true, required: true },
  ],
  create,
};
