import type { Locale } from "@/lib/site";

type ProductCopy = {
  kind: string;
  summary: string;
  includes: string[];
  needs: string;
  notice: string;
};

export type Product = {
  slug: string;
  name: string;
  /** 640 x 720 image in public/images/products. */
  image: string;
  /** Background color of the image, so the whole image fits in any card size. */
  imageBackground: string;
  locales: Record<Locale, ProductCopy>;
  /** Leave it out until the price is decided. */
  priceUsd?: number;
  /** Leave it out until the page it opens is public. Without it there is no button, only "Coming soon". */
  url?: string;
};

/**
 * Products on /products, in display order. To add one, add an entry and its image.
 *
 * This list is for the site only. The LinkedIn, X, news and article scripts must
 * not read it; lib/products.test.ts checks that.
 */
export const products: Product[] = [
  {
    // Two formats, one entry and one link on purpose. Do not split it.
    slug: "rules-that-stick",
    name: "Rules That Stick",
    image: "/images/products/rules-that-stick-ebook.png",
    imageBackground: "#141414",
    priceUsd: 9,
    // Sends each visitor to one of the two sales pages and counts the visit as coming from the site.
    url: "https://rules-that-stick.vercel.app/go?src=site",
    locales: {
      en: {
        kind: "E-book or skills for Claude Code",
        summary:
          "Your AI agent reads the rule, agrees and breaks it anyway. Rules That Stick turns the few rules that matter into a check that runs before the agent acts.",
        includes: [
          "E-book: 66 pages in PDF, with every script, a ready-made skill and an agent as separate files",
          "Skills: three, to sort your rules, check them and count which ones still break",
        ],
        needs:
          "The two formats are sold separately, at the same price. The skills and the checks in the e-book need Claude Code and Python 3.8 or later; the checks also need Git. Eight of the 14 chapters work with any AI assistant.",
        notice: "Unofficial. Not made or endorsed by Anthropic, OpenAI, Google or GitHub.",
      },
      pt: {
        kind: "E-book ou skills para o Claude Code",
        summary:
          "O agente de IA lê a regra, concorda e quebra mesmo assim. O Rules That Stick transforma as poucas regras que importam em uma checagem que roda antes de o agente agir.",
        includes: [
          "E-book: 66 páginas em PDF, com os programas, uma skill pronta e um agente em arquivos separados",
          "Skills: três, para organizar as regras, conferir e contar quais ainda são quebradas",
        ],
        needs:
          "Os dois formatos são vendidos separadamente, pelo mesmo preço. As skills e as checagens do e-book pedem o Claude Code e o Python 3.8 ou mais novo; as checagens pedem também o Git. Oito dos 14 capítulos servem para qualquer assistente de IA.",
        notice: "Produto independente. Não é feito nem endossado por Anthropic, OpenAI, Google ou GitHub.",
      },
    },
  },
  {
    slug: "does-this-sale-pay",
    name: "Does This Sale Pay?",
    image: "/images/products/does-this-sale-pay.png",
    imageBackground: "#8FDCC4",
    locales: {
      en: {
        kind: "Spreadsheet for Etsy sellers",
        summary:
          "It shows what you keep on each order and how big a discount each product can take before it loses money.",
        includes: [
          "Spreadsheet in .xlsx, with no macros",
          "Short guide in PDF, with one product worked out from start to finish",
          "Etsy fees for 61 countries, each with its source",
        ],
        needs: "You type in your own prices and costs. It does not connect to your shop.",
        notice: "Etsy is a trademark of Etsy, Inc. This content is not created or endorsed by Etsy, Inc.",
      },
      pt: {
        kind: "Planilha para quem vende no Etsy",
        summary:
          "Mostra quanto sobra em cada pedido e até onde vai o desconto de cada produto antes de dar prejuízo.",
        includes: [
          "Planilha em .xlsx, sem macros",
          "Guia curto em PDF, com um produto calculado do começo ao fim",
          "Taxas do Etsy para 61 países, cada uma com a fonte",
        ],
        needs: "Você digita os seus preços e custos. Ela não se conecta à sua loja.",
        notice: "Etsy é uma marca da Etsy, Inc. Este conteúdo não é criado nem endossado pela Etsy, Inc.",
      },
    },
  },
];
