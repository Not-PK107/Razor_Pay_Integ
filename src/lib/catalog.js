export const STORE_CURRENCY = "INR";

export const SHOP_INFO = {
  name: "Kanso Storefront",
  description:
    "Curated everyday hardware, carry goods, and homeware designed for calm daily rituals — with instant Razorpay checkout.",
};

export const DEFAULT_CATEGORIES = [
  {
    id: "cat_audio_tech",
    handle: "audio-tech",
    title: "Audio & Tech",
    description:
      "Precision acoustic gear, wireless power, and tactile desktop hardware.",
    image: {
      url: "/images/products/studio-headphones.jpg",
      altText: "Audio and Tech collection",
      width: 900,
      height: 1200,
    },
    seo: {
      title: "Audio & Tech",
      description: "Precision acoustic gear, wireless power, and tactile hardware.",
    },
  },
  {
    id: "cat_workspace",
    handle: "workspace",
    title: "Desk & Workspace",
    description:
      "Focused tools crafted from anodized aluminum, merino felt, and full-grain leather.",
    image: {
      url: "/images/products/mechanical-keyboard.jpg",
      altText: "Desk and Workspace collection",
      width: 900,
      height: 1200,
    },
    seo: {
      title: "Desk & Workspace",
      description: "Focused workspace tools and accessories.",
    },
  },
  {
    id: "cat_carry_travel",
    handle: "carry-travel",
    title: "Carry & Travel",
    description:
      "Weather-resistant packs, travel essentials, and heavyweight organic layers.",
    image: {
      url: "/images/products/canvas-backpack.jpg",
      altText: "Carry and Travel collection",
      width: 900,
      height: 1200,
    },
    seo: {
      title: "Carry & Travel",
      description: "Durable packs and everyday carry essentials.",
    },
  },
  {
    id: "cat_home_living",
    handle: "home-living",
    title: "Home & Living",
    description:
      "Hand-glazed stoneware and insulated vessels made for slow mornings.",
    image: {
      url: "/images/products/ceramic-pourover.jpg",
      altText: "Home and Living collection",
      width: 900,
      height: 1200,
    },
    seo: {
      title: "Home & Living",
      description: "Stoneware and vessels for slow daily rituals.",
    },
  },
];

function money(amount) {
  return {
    amount: String(amount),
    currencyCode: STORE_CURRENCY,
  };
}

export const DEFAULT_PRODUCTS = [
  {
    id: "prod_studio_anc_headphones",
    handle: "kanso-studio-anc-headphones",
    title: "Kanso Studio ANC Headphones",
    description:
      "Custom 40mm beryllium-coated drivers paired with adaptive hybrid noise cancellation and 45 hours of battery life. Memory-foam ear cushions wrapped in breathable vegan leather deliver all-day listening comfort.",
    availableForSale: true,
    productType: "Audio",
    vendor: "Kanso Audio",
    tags: ["wireless", "anc", "bluetooth", "featured"],
    categoryHandles: ["audio-tech"],
    createdAt: "2026-10-18T10:00:00Z",
    bestsellerScore: 98,
    seo: {
      title: "Kanso Studio ANC Headphones",
      description: "Wireless adaptive noise-cancelling over-ear headphones.",
    },
    featuredImage: {
      url: "/images/products/studio-headphones.jpg",
      altText: "Kanso Studio ANC Headphones in Matte Black",
      width: 900,
      height: 1200,
    },
    images: [
      {
        url: "/images/products/studio-headphones.jpg",
        altText: "Kanso Studio ANC Headphones three-quarter view",
        width: 900,
        height: 1200,
      },
    ],
    options: [
      {
        id: "opt_headphones_color",
        name: "Finish",
        values: ["Matte Black", "Warm Graphite"],
      },
    ],
    priceRange: {
      minVariantPrice: money(12999),
      maxVariantPrice: money(12999),
    },
    compareAtPriceRange: {
      minVariantPrice: money(15999),
      maxVariantPrice: money(15999),
    },
    variants: [
      {
        id: "var_headphones_matte_black",
        title: "Matte Black",
        availableForSale: true,
        selectedOptions: [{ name: "Finish", value: "Matte Black" }],
        price: money(12999),
        compareAtPrice: money(15999),
        image: {
          url: "/images/products/studio-headphones.jpg",
          altText: "Kanso Studio ANC Headphones Matte Black",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_headphones_warm_graphite",
        title: "Warm Graphite",
        availableForSale: true,
        selectedOptions: [{ name: "Finish", value: "Warm Graphite" }],
        price: money(12999),
        compareAtPrice: money(15999),
        image: {
          url: "/images/products/studio-headphones.jpg",
          altText: "Kanso Studio ANC Headphones Warm Graphite",
          width: 900,
          height: 1200,
        },
      },
    ],
    collections: [{ id: "cat_audio_tech", handle: "audio-tech", title: "Audio & Tech" }],
  },
  {
    id: "prod_monolith_keyboard",
    handle: "monolith-75-mechanical-keyboard",
    title: "Monolith 75% Mechanical Keyboard",
    description:
      "CNC-machined 6063 aluminum chassis with gasket-mounted acoustic dampening, hot-swappable switches, and PBT dye-sublimated keycaps. Connects seamlessly via USB-C or tri-mode low-latency Bluetooth 5.3.",
    availableForSale: true,
    productType: "Workspace",
    vendor: "Monolith",
    tags: ["keyboard", "mechanical", "aluminum", "wireless"],
    categoryHandles: ["workspace", "audio-tech"],
    createdAt: "2026-10-16T10:00:00Z",
    bestsellerScore: 94,
    seo: {
      title: "Monolith 75% Mechanical Keyboard",
      description: "Anodized aluminum gasket-mounted wireless mechanical keyboard.",
    },
    featuredImage: {
      url: "/images/products/mechanical-keyboard.jpg",
      altText: "Monolith 75% Mechanical Keyboard",
      width: 900,
      height: 1200,
    },
    images: [
      {
        url: "/images/products/mechanical-keyboard.jpg",
        altText: "Monolith 75% Mechanical Keyboard angle view",
        width: 900,
        height: 1200,
      },
    ],
    options: [
      {
        id: "opt_keyboard_switch",
        name: "Switch",
        values: ["Tactile Brown", "Linear Red", "Silent Cream"],
      },
    ],
    priceRange: {
      minVariantPrice: money(8499),
      maxVariantPrice: money(8999),
    },
    compareAtPriceRange: {
      minVariantPrice: money(8499),
      maxVariantPrice: money(8999),
    },
    variants: [
      {
        id: "var_keyboard_tactile",
        title: "Tactile Brown",
        availableForSale: true,
        selectedOptions: [{ name: "Switch", value: "Tactile Brown" }],
        price: money(8499),
        compareAtPrice: null,
        image: {
          url: "/images/products/mechanical-keyboard.jpg",
          altText: "Monolith 75% Mechanical Keyboard Tactile Brown",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_keyboard_linear",
        title: "Linear Red",
        availableForSale: true,
        selectedOptions: [{ name: "Switch", value: "Linear Red" }],
        price: money(8499),
        compareAtPrice: null,
        image: {
          url: "/images/products/mechanical-keyboard.jpg",
          altText: "Monolith 75% Mechanical Keyboard Linear Red",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_keyboard_silent",
        title: "Silent Cream",
        availableForSale: true,
        selectedOptions: [{ name: "Switch", value: "Silent Cream" }],
        price: money(8999),
        compareAtPrice: null,
        image: {
          url: "/images/products/mechanical-keyboard.jpg",
          altText: "Monolith 75% Mechanical Keyboard Silent Cream",
          width: 900,
          height: 1200,
        },
      },
    ],
    collections: [
      { id: "cat_workspace", handle: "workspace", title: "Desk & Workspace" },
      { id: "cat_audio_tech", handle: "audio-tech", title: "Audio & Tech" },
    ],
  },
  {
    id: "prod_nomad_backpack",
    handle: "nomad-waxed-canvas-backpack",
    title: "Nomad Waxed Canvas Backpack",
    description:
      "22L everyday commuter pack crafted from water-repellent Halley Stevensons waxed cotton canvas and vegetable-tanned bridle leather. Features a suspended 16-inch laptop sleeve and quick-access magnetic front pocket.",
    availableForSale: true,
    productType: "Carry",
    vendor: "Atelier Carry",
    tags: ["backpack", "canvas", "commute", "travel"],
    categoryHandles: ["carry-travel"],
    createdAt: "2026-10-14T10:00:00Z",
    bestsellerScore: 91,
    seo: {
      title: "Nomad Waxed Canvas Backpack",
      description: "Weather-resistant 22L waxed canvas backpack with leather trim.",
    },
    featuredImage: {
      url: "/images/products/canvas-backpack.jpg",
      altText: "Nomad Waxed Canvas Backpack in Olive Moss",
      width: 900,
      height: 1200,
    },
    images: [
      {
        url: "/images/products/canvas-backpack.jpg",
        altText: "Nomad Waxed Canvas Backpack front view",
        width: 900,
        height: 1200,
      },
    ],
    options: [
      {
        id: "opt_backpack_color",
        name: "Color",
        values: ["Olive Moss", "Field Tan"],
      },
    ],
    priceRange: {
      minVariantPrice: money(5499),
      maxVariantPrice: money(5499),
    },
    compareAtPriceRange: {
      minVariantPrice: money(6499),
      maxVariantPrice: money(6499),
    },
    variants: [
      {
        id: "var_backpack_olive",
        title: "Olive Moss",
        availableForSale: true,
        selectedOptions: [{ name: "Color", value: "Olive Moss" }],
        price: money(5499),
        compareAtPrice: money(6499),
        image: {
          url: "/images/products/canvas-backpack.jpg",
          altText: "Nomad Waxed Canvas Backpack Olive Moss",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_backpack_tan",
        title: "Field Tan",
        availableForSale: true,
        selectedOptions: [{ name: "Color", value: "Field Tan" }],
        price: money(5499),
        compareAtPrice: money(6499),
        image: {
          url: "/images/products/canvas-backpack.jpg",
          altText: "Nomad Waxed Canvas Backpack Field Tan",
          width: 900,
          height: 1200,
        },
      },
    ],
    collections: [{ id: "cat_carry_travel", handle: "carry-travel", title: "Carry & Travel" }],
  },
  {
    id: "prod_sora_pourover",
    handle: "sora-stoneware-pourover-set",
    title: "Sora Stoneware Pour-Over Set",
    description:
      "Wheel-thrown speckled stoneware dripper and matching 500ml server designed for thermal stability during extraction. Spiral interior ribs maintain clean airflow for balanced, sweet filter coffee.",
    availableForSale: true,
    productType: "Homeware",
    vendor: "Sora Craft",
    tags: ["coffee", "ceramic", "stoneware", "kitchen"],
    categoryHandles: ["home-living"],
    createdAt: "2026-10-12T10:00:00Z",
    bestsellerScore: 88,
    seo: {
      title: "Sora Stoneware Pour-Over Set",
      description: "Hand-glazed ceramic pour-over coffee dripper and carafe.",
    },
    featuredImage: {
      url: "/images/products/ceramic-pourover.jpg",
      altText: "Sora Stoneware Pour-Over Set",
      width: 900,
      height: 1200,
    },
    images: [
      {
        url: "/images/products/ceramic-pourover.jpg",
        altText: "Sora Stoneware Pour-Over Set",
        width: 900,
        height: 1200,
      },
    ],
    options: [
      {
        id: "opt_pourover_glaze",
        name: "Glaze",
        values: ["Speckled Sand", "Kiln Ivory"],
      },
    ],
    priceRange: {
      minVariantPrice: money(2799),
      maxVariantPrice: money(2799),
    },
    compareAtPriceRange: {
      minVariantPrice: money(2799),
      maxVariantPrice: money(2799),
    },
    variants: [
      {
        id: "var_pourover_sand",
        title: "Speckled Sand",
        availableForSale: true,
        selectedOptions: [{ name: "Glaze", value: "Speckled Sand" }],
        price: money(2799),
        compareAtPrice: null,
        image: {
          url: "/images/products/ceramic-pourover.jpg",
          altText: "Sora Stoneware Pour-Over Set Speckled Sand",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_pourover_ivory",
        title: "Kiln Ivory",
        availableForSale: true,
        selectedOptions: [{ name: "Glaze", value: "Kiln Ivory" }],
        price: money(2799),
        compareAtPrice: null,
        image: {
          url: "/images/products/ceramic-pourover.jpg",
          altText: "Sora Stoneware Pour-Over Set Kiln Ivory",
          width: 900,
          height: 1200,
        },
      },
    ],
    collections: [{ id: "cat_home_living", handle: "home-living", title: "Home & Living" }],
  },
  {
    id: "prod_merino_desk_mat",
    handle: "merino-felt-leather-desk-mat",
    title: "Merino Felt & Leather Desk Mat",
    description:
      "3mm German merino wool felt paired with a stitched full-grain leather cable organizer strip. Softens desk acoustics, warms cold work surfaces, and keeps your keyboard and mouse grounded.",
    availableForSale: true,
    productType: "Workspace",
    vendor: "Monolith",
    tags: ["desk", "felt", "leather", "workspace"],
    categoryHandles: ["workspace"],
    createdAt: "2026-10-10T10:00:00Z",
    bestsellerScore: 85,
    seo: {
      title: "Merino Felt & Leather Desk Mat",
      description: "Wool felt desk pad with vegetable-tanned leather accent.",
    },
    featuredImage: {
      url: "/images/products/desk-mat.jpg",
      altText: "Merino Felt and Leather Desk Mat",
      width: 900,
      height: 1200,
    },
    images: [
      {
        url: "/images/products/desk-mat.jpg",
        altText: "Merino Felt and Leather Desk Mat",
        width: 900,
        height: 1200,
      },
    ],
    options: [
      {
        id: "opt_deskmat_size",
        name: "Size",
        values: ["Medium (70x30cm)", "Large (90x40cm)"],
      },
    ],
    priceRange: {
      minVariantPrice: money(2199),
      maxVariantPrice: money(2699),
    },
    compareAtPriceRange: {
      minVariantPrice: money(2199),
      maxVariantPrice: money(2699),
    },
    variants: [
      {
        id: "var_deskmat_medium",
        title: "Medium (70x30cm)",
        availableForSale: true,
        selectedOptions: [{ name: "Size", value: "Medium (70x30cm)" }],
        price: money(2199),
        compareAtPrice: null,
        image: {
          url: "/images/products/desk-mat.jpg",
          altText: "Merino Felt Desk Mat Medium",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_deskmat_large",
        title: "Large (90x40cm)",
        availableForSale: true,
        selectedOptions: [{ name: "Size", value: "Large (90x40cm)" }],
        price: money(2699),
        compareAtPrice: null,
        image: {
          url: "/images/products/desk-mat.jpg",
          altText: "Merino Felt Desk Mat Large",
          width: 900,
          height: 1200,
        },
      },
    ],
    collections: [{ id: "cat_workspace", handle: "workspace", title: "Desk & Workspace" }],
  },
  {
    id: "prod_travel_tumbler",
    handle: "kanso-vacuum-insulated-tumbler",
    title: "Kanso Vacuum Insulated Tumbler",
    description:
      "Double-wall 18/8 stainless steel tumbler with a ceramic interior lining that preserves pure coffee and tea flavor without metallic aftertaste. Leak-proof 360-degree sip lid fits standard cup holders.",
    availableForSale: true,
    productType: "Drinkware",
    vendor: "Kanso Living",
    tags: ["tumbler", "insulated", "coffee", "travel"],
    categoryHandles: ["home-living", "carry-travel"],
    createdAt: "2026-10-08T10:00:00Z",
    bestsellerScore: 92,
    seo: {
      title: "Kanso Vacuum Insulated Tumbler",
      description: "Ceramic-lined double-wall insulated travel tumbler.",
    },
    featuredImage: {
      url: "/images/products/travel-tumbler.jpg",
      altText: "Kanso Vacuum Insulated Tumbler in Forest Olive",
      width: 900,
      height: 1200,
    },
    images: [
      {
        url: "/images/products/travel-tumbler.jpg",
        altText: "Kanso Vacuum Insulated Tumbler",
        width: 900,
        height: 1200,
      },
    ],
    options: [
      {
        id: "opt_tumbler_capacity",
        name: "Capacity",
        values: ["350ml", "470ml"],
      },
    ],
    priceRange: {
      minVariantPrice: money(1499),
      maxVariantPrice: money(1799),
    },
    compareAtPriceRange: {
      minVariantPrice: money(1899),
      maxVariantPrice: money(2199),
    },
    variants: [
      {
        id: "var_tumbler_350",
        title: "350ml",
        availableForSale: true,
        selectedOptions: [{ name: "Capacity", value: "350ml" }],
        price: money(1499),
        compareAtPrice: money(1899),
        image: {
          url: "/images/products/travel-tumbler.jpg",
          altText: "Kanso Vacuum Insulated Tumbler 350ml",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_tumbler_470",
        title: "470ml",
        availableForSale: true,
        selectedOptions: [{ name: "Capacity", value: "470ml" }],
        price: money(1799),
        compareAtPrice: money(2199),
        image: {
          url: "/images/products/travel-tumbler.jpg",
          altText: "Kanso Vacuum Insulated Tumbler 470ml",
          width: 900,
          height: 1200,
        },
      },
    ],
    collections: [
      { id: "cat_home_living", handle: "home-living", title: "Home & Living" },
      { id: "cat_carry_travel", handle: "carry-travel", title: "Carry & Travel" },
    ],
  },
  {
    id: "prod_wireless_dock",
    handle: "magstand-dual-wireless-dock",
    title: "MagStand Dual Wireless Dock",
    description:
      "Weighted brushed aluminum Qi2 magnetic charging stand that powers your phone at 15W and earbuds simultaneously. Micro-suction base stays firmly planted for effortless one-handed detachment.",
    availableForSale: true,
    productType: "Tech",
    vendor: "Kanso Audio",
    tags: ["charger", "wireless", "qi2", "aluminum"],
    categoryHandles: ["audio-tech", "workspace"],
    createdAt: "2026-10-06T10:00:00Z",
    bestsellerScore: 86,
    seo: {
      title: "MagStand Dual Wireless Dock",
      description: "Brushed aluminum 15W Qi2 magnetic dual wireless charging stand.",
    },
    featuredImage: {
      url: "/images/products/wireless-dock.jpg",
      altText: "MagStand Dual Wireless Dock",
      width: 900,
      height: 1200,
    },
    images: [
      {
        url: "/images/products/wireless-dock.jpg",
        altText: "MagStand Dual Wireless Dock",
        width: 900,
        height: 1200,
      },
    ],
    options: [
      {
        id: "opt_dock_finish",
        name: "Finish",
        values: ["Brushed Silver", "Anodized Slate"],
      },
    ],
    priceRange: {
      minVariantPrice: money(3999),
      maxVariantPrice: money(3999),
    },
    compareAtPriceRange: {
      minVariantPrice: money(3999),
      maxVariantPrice: money(3999),
    },
    variants: [
      {
        id: "var_dock_silver",
        title: "Brushed Silver",
        availableForSale: true,
        selectedOptions: [{ name: "Finish", value: "Brushed Silver" }],
        price: money(3999),
        compareAtPrice: null,
        image: {
          url: "/images/products/wireless-dock.jpg",
          altText: "MagStand Dual Wireless Dock Brushed Silver",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_dock_slate",
        title: "Anodized Slate",
        availableForSale: true,
        selectedOptions: [{ name: "Finish", value: "Anodized Slate" }],
        price: money(3999),
        compareAtPrice: null,
        image: {
          url: "/images/products/wireless-dock.jpg",
          altText: "MagStand Dual Wireless Dock Anodized Slate",
          width: 900,
          height: 1200,
        },
      },
    ],
    collections: [
      { id: "cat_audio_tech", handle: "audio-tech", title: "Audio & Tech" },
      { id: "cat_workspace", handle: "workspace", title: "Desk & Workspace" },
    ],
  },
  {
    id: "prod_organic_hoodie",
    handle: "heavyweight-organic-cotton-hoodie",
    title: "Heavyweight Organic Cotton Hoodie",
    description:
      "Cut and sewn from 480 GSM loopwheel organic combed cotton with a structured double-lined hood, dropped shoulders, and garment-dyed sage olive finish that softens with every wash.",
    availableForSale: true,
    productType: "Apparel",
    vendor: "Atelier Basics",
    tags: ["apparel", "hoodie", "organic", "cotton"],
    categoryHandles: ["carry-travel", "home-living"],
    createdAt: "2026-10-04T10:00:00Z",
    bestsellerScore: 89,
    seo: {
      title: "Heavyweight Organic Cotton Hoodie",
      description: "480 GSM garment-dyed organic cotton pullover hoodie.",
    },
    featuredImage: {
      url: "/images/products/organic-hoodie.jpg",
      altText: "Heavyweight Organic Cotton Hoodie in Sage Olive",
      width: 900,
      height: 1200,
    },
    images: [
      {
        url: "/images/products/organic-hoodie.jpg",
        altText: "Heavyweight Organic Cotton Hoodie folded",
        width: 900,
        height: 1200,
      },
    ],
    options: [
      {
        id: "opt_hoodie_size",
        name: "Size",
        values: ["S", "M", "L", "XL"],
      },
    ],
    priceRange: {
      minVariantPrice: money(3299),
      maxVariantPrice: money(3299),
    },
    compareAtPriceRange: {
      minVariantPrice: money(3299),
      maxVariantPrice: money(3299),
    },
    variants: [
      {
        id: "var_hoodie_s",
        title: "S",
        availableForSale: true,
        selectedOptions: [{ name: "Size", value: "S" }],
        price: money(3299),
        compareAtPrice: null,
        image: {
          url: "/images/products/organic-hoodie.jpg",
          altText: "Heavyweight Organic Cotton Hoodie Size S",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_hoodie_m",
        title: "M",
        availableForSale: true,
        selectedOptions: [{ name: "Size", value: "M" }],
        price: money(3299),
        compareAtPrice: null,
        image: {
          url: "/images/products/organic-hoodie.jpg",
          altText: "Heavyweight Organic Cotton Hoodie Size M",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_hoodie_l",
        title: "L",
        availableForSale: true,
        selectedOptions: [{ name: "Size", value: "L" }],
        price: money(3299),
        compareAtPrice: null,
        image: {
          url: "/images/products/organic-hoodie.jpg",
          altText: "Heavyweight Organic Cotton Hoodie Size L",
          width: 900,
          height: 1200,
        },
      },
      {
        id: "var_hoodie_xl",
        title: "XL",
        availableForSale: false,
        selectedOptions: [{ name: "Size", value: "XL" }],
        price: money(3299),
        compareAtPrice: null,
        image: {
          url: "/images/products/organic-hoodie.jpg",
          altText: "Heavyweight Organic Cotton Hoodie Size XL",
          width: 900,
          height: 1200,
        },
      },
    ],
    collections: [
      { id: "cat_carry_travel", handle: "carry-travel", title: "Carry & Travel" },
      { id: "cat_home_living", handle: "home-living", title: "Home & Living" },
    ],
  },
];

export function filterAndSortProducts(
  products = DEFAULT_PRODUCTS,
  { query = "", category = "", sort = "CREATED_AT" } = {}
) {
  const normalizedQuery = query.trim().toLowerCase();
  const normalizedCategory = category.trim().toLowerCase();

  let list = [...products];

  if (normalizedCategory && normalizedCategory !== "all") {
    list = list.filter((product) =>
      product.categoryHandles?.some(
        (handle) => handle.toLowerCase() === normalizedCategory
      )
    );
  }

  if (normalizedQuery) {
    list = list.filter((product) => {
      const searchable = [
        product.title,
        product.description,
        product.vendor,
        product.productType,
        ...(product.tags || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return searchable.includes(normalizedQuery);
    });
  }

  list.sort((a, b) => {
    const priceA = Number(a.priceRange?.minVariantPrice?.amount || 0);
    const priceB = Number(b.priceRange?.minVariantPrice?.amount || 0);

    switch (sort) {
      case "BEST_SELLING":
        return (b.bestsellerScore || 0) - (a.bestsellerScore || 0);
      case "PRICE_ASC":
        return priceA - priceB;
      case "PRICE_DESC":
        return priceB - priceA;
      case "TITLE":
        return a.title.localeCompare(b.title);
      case "CREATED":
      case "CREATED_AT":
      default:
        return (
          new Date(b.createdAt || 0).getTime() -
          new Date(a.createdAt || 0).getTime()
        );
    }
  });

  return list;
}

export function getProductByHandleFromList(
  handle,
  products = DEFAULT_PRODUCTS
) {
  if (!handle) return null;
  return products.find((p) => p.handle === handle) || null;
}

export function getRecommendationsForProduct(
  product,
  products = DEFAULT_PRODUCTS,
  limit = 4
) {
  if (!product) return [];
  const categories = new Set(product.categoryHandles || []);
  const others = products.filter((p) => p.id !== product.id);
  const scored = others.map((candidate) => {
    const sharedCategories = (candidate.categoryHandles || []).filter((c) =>
      categories.has(c)
    ).length;
    return {
      product: candidate,
      score: sharedCategories * 100 + (candidate.bestsellerScore || 0),
    };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((entry) => entry.product);
}

export function getCategoryByHandleFromList(
  handle,
  categories = DEFAULT_CATEGORIES
) {
  if (!handle) return null;
  return categories.find((c) => c.handle === handle) || null;
}

export function findVariantById(
  variantId,
  products = DEFAULT_PRODUCTS
) {
  if (!variantId) return null;
  for (const product of products) {
    const variant = (product.variants || []).find((v) => v.id === variantId);
    if (variant) {
      return { product, variant };
    }
  }
  return null;
}
