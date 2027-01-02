// Literal approved-review source text and local media; no published page mutation.
export const EXTRA_SECTION_PAGES=Object.freeze({"food-and-essentials":"Food & essentials","ride-your-own":"Ride your own","group-tours":"Group tours"});
export const SECTION_SLOTS=Object.freeze({
  "home:guided-tours": {
    "page": "home",
    "selector": "main section[aria-labelledby=\"adventure-heading\"] .adventure-grid article:nth-child(1)",
    "title": "Guided UTV Tours",
    "body": "See waterfalls, overlooks, and trail highlights with a local guide.",
    "photo": "creek.webp",
    "choices": [
      [
        "creek.webp",
        "Waterfall along the Mill Creek trails"
      ],
      [
        "trailhead-rides.webp",
        "UTVs and riders at the trailhead"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall on the Blue Loop"
      ]
    ],
    "sourceVersion": "08629c2c067c8b9a18d19f29a32b8016fc955131e75d2013109b96138cf2b3fa"
  },
  "home:utv-rentals": {
    "page": "home",
    "selector": "main section[aria-labelledby=\"adventure-heading\"] .adventure-grid article:nth-child(2)",
    "title": "UTV Rentals – Guided",
    "body": "Choose a Kawasaki KRX 1000 rental with 2-, 4- or 5-seat options.",
    "photo": "utv-rental-fleet.webp",
    "choices": [
      [
        "utv-rental-fleet.webp",
        "Kawasaki UTVs at Mill Creek Outfitters"
      ],
      [
        "trailhead-rides.webp",
        "UTVs and riders at the trailhead"
      ]
    ],
    "sourceVersion": "8aa1796d30bba09f71df40fe47a0b10bdd0aa4601bd92cbbaac783e3a248ca66"
  },
  "home:lodging": {
    "page": "home",
    "selector": "main section[aria-labelledby=\"adventure-heading\"] .adventure-grid article:nth-child(3)",
    "title": "Cabins & RV / Tent Sites",
    "body": "Stay on the property, unload and ride directly into the Ozarks.",
    "photo": "deluxe-double-queen-example.webp",
    "choices": [
      [
        "deluxe-double-queen-example.webp",
        "Example of a deluxe double-queen cabin interior at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "rustic-cabin-example.webp",
        "Rustic cabin category photo"
      ]
    ],
    "sourceVersion": "2fe893ca66f9867b87676f9f8be6ded3902b8973cf6f131fb6e4a0d9f42e784f"
  },
  "lodging:cabins": {
    "page": "lodging",
    "selector": "main .guest-card-grid article:nth-child(1)",
    "title": "Cabins",
    "body": "Bunk, rustic and deluxe cabins, with private bathrooms, heat and A/C. Bring your own bedding and towels.",
    "photo": "deluxe-double-queen-example.webp",
    "choices": [
      [
        "deluxe-double-queen-example.webp",
        "Example of a double-queen cabin interior at Mill Creek"
      ],
      [
        "bunk-cabin-example.webp",
        "Bunk cabin category photo"
      ],
      [
        "rustic-cabin-example.webp",
        "Rustic cabin category photo"
      ],
      [
        "deluxe-single-queen-example.webp",
        "Single-queen cabin category photo"
      ]
    ],
    "sourceVersion": "e06a089bf7b068639c904a3c1562844a05123190575a9b780175233ea57e58d7"
  },
  "lodging:rv-sites": {
    "page": "lodging",
    "selector": "main .guest-card-grid article:nth-child(2)",
    "title": "RV Sites",
    "body": "Full hookups or water and electric, with picnic tables, fire rings and a bathhouse.",
    "photo": "full-hookup-example.webp",
    "choices": [
      [
        "full-hookup-example.webp",
        "RV site example"
      ],
      [
        "water-electric-example.webp",
        "Water and electric site example"
      ]
    ],
    "sourceVersion": "60b06d49a6aa4fb9c79aba449c4d61f0691ca9b0be9821b64b520dc716d613e9"
  },
  "lodging:tent-camping": {
    "page": "lodging",
    "selector": "main .guest-card-grid article:nth-child(3)",
    "title": "Tent Camping",
    "body": "Open camping areas near the trails. No numbered tent pads; spots vary by availability.",
    "photo": "tent-camp-example.webp",
    "choices": [
      [
        "tent-camp-example.webp",
        "Evening at the campground"
      ]
    ],
    "sourceVersion": "0b33aed974077942e992375112c48b124bbe3495c45d2e9ce0e6418e9e56c99f"
  },
  "cabins:deluxe-double": {
    "page": "cabins",
    "selector": "main .guest-card-grid article:nth-child(1)",
    "title": "Deluxe Cabin - Double Queen",
    "body": "Two queen beds, private bathroom and kitchen basics. Sleeps up to four.",
    "photo": "deluxe-double-queen-example.webp",
    "choices": [
      [
        "deluxe-double-queen-example.webp",
        "Double-queen cabin category photo"
      ]
    ],
    "sourceVersion": "f5b504b9f3300ef02e4c8a21fcf8d99869777cc47ff9140c745da90bd01a2dec"
  },
  "cabins:deluxe-single": {
    "page": "cabins",
    "selector": "main .guest-card-grid article:nth-child(2)",
    "title": "Deluxe Cabin - Single Queen",
    "body": "A queen bed and full-size futon, private bathroom and kitchen basics.",
    "photo": "deluxe-single-queen-example.webp",
    "choices": [
      [
        "deluxe-single-queen-example.webp",
        "Single-queen cabin category photo"
      ]
    ],
    "sourceVersion": "6aa5f95d98e96da5be2bd56920d4b4d7d2a3b71a45c38b14991e3f2b3141a4c0"
  },
  "cabins:bunk": {
    "page": "cabins",
    "selector": "main .guest-card-grid article:nth-child(3)",
    "title": "Bunk Cabins (A & B)",
    "body": "Four Twin XL bunks and a private bathroom. Sleeps up to four.",
    "photo": "bunk-cabin-example.webp",
    "choices": [
      [
        "bunk-cabin-example.webp",
        "Bunk cabin category photo"
      ]
    ],
    "sourceVersion": "25b7e7d438221983285d1774018f19dcd351c26cc64cf9323844f1908da55832"
  },
  "cabins:rustic": {
    "page": "cabins",
    "selector": "main .guest-card-grid article:nth-child(4)",
    "title": "Rustic Cabins (C & D)",
    "body": "A Twin XL / Full XL bunk and full-size futon. Sleeps up to five.",
    "photo": "rustic-cabin-example.webp",
    "choices": [
      [
        "rustic-cabin-example.webp",
        "Rustic cabin category photo"
      ]
    ],
    "sourceVersion": "1c9b9e88db9b00feb56741ecff34ab849f3d34a974b113f6c27dd14386db7342"
  },
  "camping-and-rv-sites:full-hookup": {
    "page": "camping-and-rv-sites",
    "selector": "main .guest-card-grid article:nth-child(1)",
    "title": "Full Hookup RV Sites",
    "body": "Water, sewer and 20/30/50 amp electric, plus a picnic table and fire ring.",
    "photo": "full-hookup-example.webp",
    "choices": [
      [
        "full-hookup-example.webp",
        "Full-hookup RV site example"
      ]
    ],
    "sourceVersion": "45b9dc91a091b84454f514457368f349dbcfa32b2550fe04eb5b023662a23d61"
  },
  "camping-and-rv-sites:water-electric": {
    "page": "camping-and-rv-sites",
    "selector": "main .guest-card-grid article:nth-child(2)",
    "title": "Water & Electric RV / Tent Sites",
    "body": "Water and power at your site, with access to the dump station. Tent camping is welcome.",
    "photo": "water-electric-example.webp",
    "choices": [
      [
        "water-electric-example.webp",
        "Water and electric site example"
      ]
    ],
    "sourceVersion": "8d093246620c3affe2ecc56c80117ed7dcf4eed2ac482ded129161582f20148e"
  },
  "guided-tours:blue-loop": {
    "page": "guided-tours",
    "selector": "main .guest-card-grid article:nth-child(1)",
    "title": "Blue Loop Tour",
    "body": "A scenic ride to waterfalls, rock formations and overlooks on the north end of the trail system. Good for first-time riders and families.",
    "photo": "blue-loop.webp",
    "choices": [
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ]
    ],
    "sourceVersion": "b266bf85a48aaf1b2a2c3be1e3182e8fd395ba7c1ca0d41c5c75c9fabdfff8be"
  },
  "guided-tours:frog-bayou": {
    "page": "guided-tours",
    "selector": "main .guest-card-grid article:nth-child(2)",
    "title": "Frog Bayou Falls Tour",
    "body": "Ride through the forest to Frog Bayou Falls, with creek crossings and time to stop and explore.",
    "photo": "frog.webp",
    "choices": [
      [
        "frog.webp",
        "Waterfall in the Ozarks"
      ],
      [
        "frog-falls-family.webp",
        "Family at Frog Bayou Falls"
      ]
    ],
    "sourceVersion": "e2221b459528789a68bfe8d7132162ed81d7db8a21b6063fe491647cceec0b4c"
  },
  "guided-tours:mountain-fork": {
    "page": "guided-tours",
    "selector": "main .guest-card-grid article:nth-child(3)",
    "title": "60 Foot Falls & Mountain Fork Creek Falls Tour",
    "body": "A longer guided route with two major waterfall stops, creek crossings and Hanging Rock overlook.",
    "photo": "mountain.webp",
    "choices": [
      [
        "mountain.webp",
        "Waterfall along the Mountain Fork Creek route"
      ]
    ],
    "sourceVersion": "dddbfa9ac707d4b5a53f041db08720e0710ee32b04de92b2a2f7d29ae389dda3"
  },
  "guided-tours:oark-loop": {
    "page": "guided-tours",
    "selector": "main .guest-card-grid article:nth-child(4)",
    "title": "Oark Loop Full Day Tour",
    "body": "Take forest trails and Arkansas backroads to lunch at the historic Oark General Store.",
    "photo": "oark.webp",
    "choices": [
      [
        "oark.webp",
        "Historic Oark store"
      ]
    ],
    "sourceVersion": "1367bf2ef12c27b5c0d36232565254bdea4db930cb473440a55e1556ee7d186e"
  },
  "guided-tours:bigfoot": {
    "page": "guided-tours",
    "selector": "main .guest-card-grid article:nth-child(5)",
    "title": "Bigfoot / Ozark Heritage Tour",
    "body": "An all-day ride with unusual tracks, Civil War-era history, caves, overlooks and a stop at Oark.",
    "photo": "bigfoot-ride.webp",
    "choices": [
      [
        "bigfoot-ride.webp",
        "Tracks photographed along the route"
      ]
    ],
    "sourceVersion": "170e01fa20888c787bc8ee977acdc6a0d6d4a2874d16a4423f0b58bff54547fa"
  },
  "guided-tours:custom-group": {
    "page": "guided-tours",
    "selector": "main .guest-card-grid article:nth-child(6)",
    "title": "Custom & Group Tours",
    "body": "Choose a preset route or talk with us about a ride for your group.",
    "photo": "trailhead-rides.webp",
    "choices": [
      [
        "trailhead-rides.webp",
        "UTVs gathered at the trailhead"
      ]
    ],
    "sourceVersion": "1f03f07094aaccd873ec5ccba1fa1a7e9802a43f3fd2ee89e82b9add0592e6dc"
  },
  "utv-rentals:rental-intro": {
    "page": "utv-rentals",
    "selector": "main > .guest-section:nth-of-type(1)",
    "title": "Kawasaki KRX 1000 Rentals",
    "body": "Ride straight from the property. Renters receive operating and safety instructions and a handheld radio before departure. Guided rentals use tracking devices.",
    "photo": null,
    "choices": [],
    "sourceVersion": "cf1d32aceee7e9e63b5f7d420ffa7b50b998e6777e06dbec9895f4dbec564fe4"
  },
  "about:weekend": {
    "page": "about",
    "selector": "main > .guest-section:nth-of-type(3)",
    "title": "What a Weekend Here Feels Like",
    "body": "You show up, unload, and you’re on the trail in minutes.",
    "photo": null,
    "choices": [],
    "sourceVersion": "16b9360e652577c585db61a677ada9e4badaa7d70f695afeec4a2c4d3208e1f9"
  },
  "home:basecamp": {
    "page": "home",
    "selector": "main section[aria-labelledby='basecamp-heading']",
    "title": "Your Basecamp for Ozark Trail Riding",
    "body": "We're located in Combs, about 35 minutes from Fayetteville. Ride straight from camp into the Mill Creek OHV trail system without trailering.",
    "photo": null,
    "choices": [],
    "sourceVersion": "250a3997c16ab0021e85a5f94713f806c5dc3be4ac93f39d71fa7f828b986d70"
  },
  "home:meet-the-team": {
    "page": "home",
    "selector": "main section[aria-labelledby='about-heading']",
    "title": "Meet the People Who Know These Trails",
    "body": "Silas founded Mill Creek Outfitters to share his love of ATV riding and provide a comfortable basecamp for Northwest Arkansas adventures.",
    "photo": null,
    "choices": [],
    "sourceVersion": "266160f6f20af96e232095a4252604a72e3424456ff025387f572eaa966f5711"
  },
  "about:founder": {
    "page": "about",
    "selector": "main > .guest-section:nth-of-type(1)",
    "title": "Meet the Founder",
    "body": "Hello Adventurers! My name is Silas and I am the founder of Mill Creek Outfitters. I've worked for 20 years as a Registered Nurse here in Arkansas and as a travel nurse across the country. I've always had a love for the outdoors and ATV riding and have developed a strong desire to share those experiences with others. My goal is to provide you with a comfortable and convenient basecamp for your various Northwest Arkansas adventures!",
    "photo": null,
    "choices": [],
    "sourceVersion": "46d89e8956b70e40717970283962730254f83d13637a07fb5997dfc06f0a678a"
  },
  "food-and-essentials:combs-cafe": {
    "page": "food-and-essentials",
    "selector": "main > .guest-section:nth-of-type(2)",
    "title": "Combs Cafe & General Store",
    "body": "Next door to the campground. Breakfast, burgers and daily specials.",
    "photo": null,
    "choices": [],
    "sourceVersion": "8cd4834f2f3dfe5305f5c11294146504e3b51321bc8236e57797c3781c1a450d"
  },
  "food-and-essentials:aharts-store": {
    "page": "food-and-essentials",
    "selector": "main > .guest-section:nth-of-type(3)",
    "title": "Ahart’s Country Store",
    "body": "A nearby stop for food, fuel, ice, snacks and other supplies, next to Dollar General.",
    "photo": null,
    "choices": [],
    "sourceVersion": "55c02dd5dc010244e396754b4171d0265ffc0e9650397a4a386363c92207d776"
  },
  "food-and-essentials:pig-trail-cafe": {
    "page": "food-and-essentials",
    "selector": "main > .guest-section:nth-of-type(4)",
    "title": "Pig Trail Bypass Country Cafe",
    "body": "Burgers, sandwiches and other comfort food.",
    "photo": null,
    "choices": [],
    "sourceVersion": "3017ac3c13d7c9dc93fcd6f89562f607e6915846e1608c0666fdbca568185452"
  },
  "food-and-essentials:dollar-general": {
    "page": "food-and-essentials",
    "selector": "main > .guest-section:nth-of-type(5)",
    "title": "Dollar General",
    "body": "Drinks, snacks and supplies.",
    "photo": null,
    "choices": [],
    "sourceVersion": "4efdd8a8e8a5bfd0115ade0b382a320d7ebccfb5d419ebc0e36d82fb9736d8a7"
  },
  "ride-your-own:why-guide": {
    "page": "ride-your-own",
    "selector": "main > .guest-section:nth-of-type(1)",
    "title": "Why Ride With a Guide?",
    "body": "A local guide helps you connect the trails and find the waterfalls, overlooks and historic stops along the route.",
    "photo": null,
    "choices": [],
    "sourceVersion": "f27239f6eb8b16538218ed985a322d1c2b36b14c747fa4093e9d04149102423d"
  },
  "group-tours:plan-group": {
    "page": "group-tours",
    "selector": "main > .guest-section:nth-of-type(2)",
    "title": "Plan Your Group Event",
    "body": "Tell us how many people and machines you have, your dates and the type of ride you’re looking for.",
    "photo": null,
    "choices": [],
    "sourceVersion": "1c9a67e6688b865ec8221b01d738141e410a5e29e7adc339ce0d1b36b41eb2dc"
  },
  "ride-your-own:blue-loop": {
    "page": "ride-your-own",
    "selector": "main .guest-card-grid article:nth-child(1)",
    "title": "Blue Loop Tour",
    "body": "A scenic ride to waterfalls, rock formations and overlooks on the north end of the trail system. Good for first-time riders and families.",
    "photo": "blue-loop.webp",
    "choices": [
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ]
    ],
    "sourceVersion": "ff58f9c2d6b541a218fd53216a5f3111640056712f4e0732c5b3cd32bd2c78d8"
  },
  "ride-your-own:frog-bayou": {
    "page": "ride-your-own",
    "selector": "main .guest-card-grid article:nth-child(2)",
    "title": "Frog Bayou Falls Tour",
    "body": "Ride through the forest to Frog Bayou Falls, with creek crossings and time to stop and explore.",
    "photo": "frog.webp",
    "choices": [
      [
        "frog.webp",
        "Waterfall in the Ozarks"
      ],
      [
        "frog-falls-family.webp",
        "Family at Frog Bayou Falls"
      ]
    ],
    "sourceVersion": "75c0e1a13683b433d4126155e1153ea0293aaa572aa63836199fa30156dbca0d"
  },
  "ride-your-own:mountain-fork": {
    "page": "ride-your-own",
    "selector": "main .guest-card-grid article:nth-child(3)",
    "title": "60 Foot Falls & Mountain Fork Creek Falls Tour",
    "body": "A longer guided route with two major waterfall stops, creek crossings and Hanging Rock overlook.",
    "photo": "mountain.webp",
    "choices": [
      [
        "mountain.webp",
        "Waterfall along the Mountain Fork Creek route"
      ]
    ],
    "sourceVersion": "a9549bdc26ac2b6963ddabee35b7550b209194e2d32603a88c65c1f4809d8fbb"
  },
  "ride-your-own:oark-loop": {
    "page": "ride-your-own",
    "selector": "main .guest-card-grid article:nth-child(4)",
    "title": "Oark Loop Full Day Tour",
    "body": "Take forest trails and Arkansas backroads to lunch at the historic Oark General Store.",
    "photo": "oark.webp",
    "choices": [
      [
        "oark.webp",
        "Historic Oark store"
      ]
    ],
    "sourceVersion": "f8c12a99b16a808af1abc7a36aad9121aea16c3c7cd3089b41161124abee9dfd"
  },
  "ride-your-own:bigfoot": {
    "page": "ride-your-own",
    "selector": "main .guest-card-grid article:nth-child(5)",
    "title": "Bigfoot / Ozark Heritage Tour",
    "body": "An all-day ride with unusual tracks, Civil War-era history, caves, overlooks and a stop at Oark.",
    "photo": "bigfoot-ride.webp",
    "choices": [
      [
        "bigfoot-ride.webp",
        "Tracks photographed along the route"
      ]
    ],
    "sourceVersion": "adc5baab891eba88d2337c624cc7d598a6bd7e5cfe8e1714ea5005c774fb44ca"
  },
  "group-tours:blue-loop": {
    "page": "group-tours",
    "selector": "main .guest-card-grid article:nth-child(1)",
    "title": "Blue Loop Tour",
    "body": "A scenic ride to waterfalls, rock formations and overlooks on the north end of the trail system. Good for first-time riders and families.",
    "photo": "blue-loop.webp",
    "choices": [
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ]
    ],
    "sourceVersion": "c808f4700d5d2cdec410b5dc861552e9e34bc19f28ad7866a221ce52dfa58f99"
  },
  "group-tours:frog-bayou": {
    "page": "group-tours",
    "selector": "main .guest-card-grid article:nth-child(2)",
    "title": "Frog Bayou Falls Tour",
    "body": "Ride through the forest to Frog Bayou Falls, with creek crossings and time to stop and explore.",
    "photo": "frog.webp",
    "choices": [
      [
        "frog.webp",
        "Waterfall in the Ozarks"
      ],
      [
        "frog-falls-family.webp",
        "Family at Frog Bayou Falls"
      ]
    ],
    "sourceVersion": "1fca2ecacff63c85d34931eaec5dfe28064d233275dd1c122163c15242e98c50"
  },
  "group-tours:mountain-fork": {
    "page": "group-tours",
    "selector": "main .guest-card-grid article:nth-child(3)",
    "title": "60 Foot Falls & Mountain Fork Creek Falls Tour",
    "body": "A longer guided route with two major waterfall stops, creek crossings and Hanging Rock overlook.",
    "photo": "mountain.webp",
    "choices": [
      [
        "mountain.webp",
        "Waterfall along the Mountain Fork Creek route"
      ]
    ],
    "sourceVersion": "f17a29acb7ce8374f8dce9a695935c19818ae5ce6305869e59671c5e5c98e2bc"
  },
  "group-tours:oark-loop": {
    "page": "group-tours",
    "selector": "main .guest-card-grid article:nth-child(4)",
    "title": "Oark Loop Full Day Tour",
    "body": "Take forest trails and Arkansas backroads to lunch at the historic Oark General Store.",
    "photo": "oark.webp",
    "choices": [
      [
        "oark.webp",
        "Historic Oark store"
      ]
    ],
    "sourceVersion": "d672ae8726f0dfdbbc2d4abf76ba714a90f2a1e3e07769a167b02832052ddb33"
  },
  "group-tours:bigfoot": {
    "page": "group-tours",
    "selector": "main .guest-card-grid article:nth-child(5)",
    "title": "Bigfoot / Ozark Heritage Tour",
    "body": "An all-day ride with unusual tracks, Civil War-era history, caves, overlooks and a stop at Oark.",
    "photo": "bigfoot-ride.webp",
    "choices": [
      [
        "bigfoot-ride.webp",
        "Tracks photographed along the route"
      ]
    ],
    "sourceVersion": "b6db345aad5f7448c1a00683e4f88152e1c852f78e12c643885387f4bab4d525"
  },
  "faq:what-is-mill-creek-outfitters": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(1) details:nth-of-type(1)",
    "kind": "faq",
    "title": "What is Mill Creek Outfitters?",
    "body": "A campground and outfitter in Combs, Arkansas with cabins, RV sites, tent camping, UTV rentals and guided tours.",
    "photo": null,
    "choices": [],
    "sourceVersion": "e68ff29326e032e213d8e0ac783e995cd29250f6194efac311a933b97bfeeae2"
  },
  "faq:where-are-you-located": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(1) details:nth-of-type(2)",
    "kind": "faq",
    "title": "Where are you located?",
    "body": "145 Madison 5334, Combs, Arkansas 72721, about 35 minutes southeast of Fayetteville.",
    "photo": null,
    "choices": [],
    "sourceVersion": "9d1c147e1547e59d6ce1862596e33f1580350e6296878ddb4adf5fd3a7420fb4"
  },
  "faq:how-long-should-we-stay": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(2) details:nth-of-type(1)",
    "kind": "faq",
    "title": "How long should we stay?",
    "body": "Most guests stay two or three days, allowing time for at least one full riding day and time at camp.",
    "photo": null,
    "choices": [],
    "sourceVersion": "51977fc830ccbdfb71a817453704a561897a9f4ee8f299e7a521cd46d52e746c"
  },
  "faq:what-should-we-bring": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(2) details:nth-of-type(2)",
    "kind": "faq",
    "title": "What should we bring?",
    "body": "Outdoor clothes, closed-toe shoes for riding and personal items. For cabins, bring bedding and towels; RV and tent campers should bring their camping gear.",
    "photo": null,
    "choices": [],
    "sourceVersion": "ba7ab38b8e34adc529bfc169610404d5e9e1d99e907e68e50103e3daceffae72"
  },
  "faq:do-i-need-to-trailer-my-utv-to-the-trails": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(3) details:nth-of-type(1)",
    "kind": "faq",
    "title": "Do I need to trailer my UTV to the trails?",
    "body": "No. Ride directly from camp into the Mill Creek trail system.",
    "photo": null,
    "choices": [],
    "sourceVersion": "93eeb5265534656848f5c822677e56575e3de58882e0f5d01691291dd28f1457"
  },
  "faq:what-are-the-trails-like": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(3) details:nth-of-type(2)",
    "kind": "faq",
    "title": "What are the trails like?",
    "body": "Forest trails, hills, rocky sections, creek crossings and scenic stops. Conditions vary.",
    "photo": null,
    "choices": [],
    "sourceVersion": "479c5952344c72de2c5843878b3a29bc3e9788da16a4a46bb11af81b9c55d914"
  },
  "faq:are-waterfalls-always-flowing": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(3) details:nth-of-type(3)",
    "kind": "faq",
    "title": "Are waterfalls always flowing?",
    "body": "No. Water levels depend on recent rainfall.",
    "photo": null,
    "choices": [],
    "sourceVersion": "bcb9ad782109204bcbf7542a036f6b5c2972be5bdfeed597a9873a2423414b89"
  },
  "faq:which-tour-is-best-for-beginners": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(3) details:nth-of-type(4)",
    "kind": "faq",
    "title": "Which tour is best for beginners?",
    "body": "Shorter guided options are a good place to start. Contact us for a route suitable for your party and conditions.",
    "photo": null,
    "choices": [],
    "sourceVersion": "83ae92efa623546c51a6bde4b2e714ddb6f79c4fec436e775ea6a40c974dffbf"
  },
  "faq:can-i-bring-my-own-utv": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(4) details:nth-of-type(1)",
    "kind": "faq",
    "title": "Can I bring my own UTV?",
    "body": "Yes. Bring your machine or reserve a Kawasaki KRX rental. Guide-led tours are available.",
    "photo": null,
    "choices": [],
    "sourceVersion": "d3ec900417f76162cf47d45915c2f392b94345906e7a7d33563117c155c03eba"
  },
  "faq:how-many-seats-are-available": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(4) details:nth-of-type(2)",
    "kind": "faq",
    "title": "How many seats are available?",
    "body": "There are 2-, 4- and 5-seat options; confirm the model and passenger requirements when booking.",
    "photo": null,
    "choices": [],
    "sourceVersion": "0f4bd9a4dc56ac4f5a282872e084b20b11283eb991dbd7f01fefc7604f698df7"
  },
  "faq:is-wifi-available": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(5) details:nth-of-type(1)",
    "kind": "faq",
    "title": "Is Wi-Fi available?",
    "body": "Yes, at cabins and RV sites. Connection details are provided at check-in.",
    "photo": null,
    "choices": [],
    "sourceVersion": "585021b29904268ef1e8fc6cc5f8ddcabdccd0e1aa09015aef9e7288cf2c20b5"
  },
  "faq:are-rv-sites-full-hookup": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(5) details:nth-of-type(2)",
    "kind": "faq",
    "title": "Are RV sites full hookup?",
    "body": "We offer both full-hookup and water/electric sites. Check the map for the site types.",
    "photo": null,
    "choices": [],
    "sourceVersion": "3489f4980238d47af71de35c1cd63f4ea0cf04b4b86e39608c06a134973347d8"
  },
  "faq:do-i-need-to-bring-bedding": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(5) details:nth-of-type(4)",
    "kind": "faq",
    "title": "Do I need to bring bedding?",
    "body": "Yes. Bring your own bedding and towels for a cabin stay.",
    "photo": null,
    "choices": [],
    "sourceVersion": "7129d06d5ec29417ede2e332deea7775126daf0ea0695d5a75c70f615daa17ff"
  },
  "faq:can-you-help-me-plan-my-trip": {
    "page": "faq",
    "selector": "main .guest-section:nth-of-type(6) details:nth-of-type(2)",
    "kind": "faq",
    "title": "Can you help me plan my trip?",
    "body": "Yes. Give us a call or send us an email.",
    "photo": null,
    "choices": [],
    "sourceVersion": "ede851ed46d79f727000531b3357ff25fc2140a8f1333d6707ab665a96733e66"
  },
  "gallery:photo-1": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(1)",
    "kind": "gallery",
    "title": "UTV above a waterfall",
    "body": "UTV above a waterfall",
    "photo": "blue-loop.webp",
    "choices": [
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "c30a739c94dd428c0238c21d19f186a4e82a1621a9bb882e64a3080fe0516956"
  },
  "gallery:photo-2": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(2)",
    "kind": "gallery",
    "title": "Visitors beside Frog Bayou Falls",
    "body": "Visitors beside Frog Bayou Falls",
    "photo": "frog-falls-family.webp",
    "choices": [
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "2c8d205177a4719093a9e29054342f3037d87d9a30139ecb0edde64b63007d1c"
  },
  "gallery:photo-3": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(3)",
    "kind": "gallery",
    "title": "Waterfall along the trail",
    "body": "Waterfall along the trail",
    "photo": "mountain.webp",
    "choices": [
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "ff76897cd1ab4e652d8dd0cf887f1faa75a561ea14ee19e0397f7e60e7744f17"
  },
  "gallery:photo-4": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(4)",
    "kind": "gallery",
    "title": "Cabins at Mill Creek",
    "body": "Cabins at Mill Creek",
    "photo": "cabin-row.webp",
    "choices": [
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "628272ecde4252ac7db2b68a8fe383e5c454213ac98ff8b2c8f0cd5b8eafb33f"
  },
  "gallery:photo-5": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(5)",
    "kind": "gallery",
    "title": "Aerial view of the campground",
    "body": "Aerial view of the campground",
    "photo": "campground-overview.webp",
    "choices": [
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "ef2c49eade4593f42e190fd2e7727e0cfbd53e3a1ca6ce5cd20e6c84abb4fd65"
  },
  "gallery:photo-6": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(6)",
    "kind": "gallery",
    "title": "Mill Creek rental vehicles",
    "body": "Mill Creek rental vehicles",
    "photo": "utv-rental-fleet.webp",
    "choices": [
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "4ef636b40121dedff2667b6770d60cd82c7c4ee4f24a3367509f4e7ea09fef2f"
  },
  "gallery:photo-7": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(7)",
    "kind": "gallery",
    "title": "Evening at camp",
    "body": "Evening at camp",
    "photo": "tent-camp-example.webp",
    "choices": [
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "abe9e76819ff434b0659c8746403ca02a5836d583fceb2b73c87760aabc355a5"
  },
  "gallery:photo-8": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(8)",
    "kind": "gallery",
    "title": "Mill Creek bathhouse",
    "body": "Mill Creek bathhouse",
    "photo": "bathhouse-example.webp",
    "choices": [
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "1feb53f0d2abf5278d3e64ff6e59386d85b13b9395b85e6b0b3c1b0ec315033b"
  },
  "gallery:photo-9": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(9)",
    "kind": "gallery",
    "title": "Campfire at Mill Creek",
    "body": "Campfire at Mill Creek",
    "photo": "campfire-example.webp",
    "choices": [
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "f364a43735a26b41b40fd03a95aad0253d1af13a1681fcd3098cdb6ee4360874"
  },
  "gallery:photo-10": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(10)",
    "kind": "gallery",
    "title": "Campground at dusk",
    "body": "Campground at dusk",
    "photo": "campgrounds-dusk.webp",
    "choices": [
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "f45bbb7a5025c41572335c5c9c587fbcce2adea6279dd19982175b1d33086992"
  },
  "gallery:photo-11": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(11)",
    "kind": "gallery",
    "title": "Historic Oark store",
    "body": "Historic Oark store",
    "photo": "oark.webp",
    "choices": [
      [
        "oark.webp",
        "Historic Oark store"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ]
    ],
    "sourceVersion": "3c47272aba2b00078f5766b7c2953b5dc6699d2da2ce05824882a9db9a04b749"
  },
  "gallery:photo-12": {
    "page": "gallery",
    "selector": "main .guest-gallery figure:nth-child(12)",
    "kind": "gallery",
    "title": "Riders and machines at the trailhead",
    "body": "Riders and machines at the trailhead",
    "photo": "trailhead-rides.webp",
    "choices": [
      [
        "trailhead-rides.webp",
        "Riders and machines at the trailhead"
      ],
      [
        "blue-loop.webp",
        "UTV above a waterfall"
      ],
      [
        "frog-falls-family.webp",
        "Visitors beside Frog Bayou Falls"
      ],
      [
        "mountain.webp",
        "Waterfall along the trail"
      ],
      [
        "cabin-row.webp",
        "Cabins at Mill Creek"
      ],
      [
        "campground-overview.webp",
        "Aerial view of the campground"
      ],
      [
        "utv-rental-fleet.webp",
        "Mill Creek rental vehicles"
      ],
      [
        "tent-camp-example.webp",
        "Evening at camp"
      ],
      [
        "bathhouse-example.webp",
        "Mill Creek bathhouse"
      ],
      [
        "campfire-example.webp",
        "Campfire at Mill Creek"
      ],
      [
        "campgrounds-dusk.webp",
        "Campground at dusk"
      ],
      [
        "oark.webp",
        "Historic Oark store"
      ]
    ],
    "sourceVersion": "dcefffb96f4269f3a5a10fbd044b06d84cb8db9a969d5f900e66ae358e52d779"
  }
});

const plain=(v,n)=>typeof v==='string'&&v===v.trim()&&Array.from(v).length>0&&Array.from(v).length<=n&&!/[<>\x00-\x1f\x7f]/u.test(v);
export function sectionBaseline(slot){return typeof slot==='string'&&Object.hasOwn(SECTION_SLOTS,slot)?SECTION_SLOTS[slot]:null;}
export function validSection(slot,title,body,photo){
 const s=sectionBaseline(slot);
 return !!s&&plain(title,180)&&plain(body,1200)&&(s.photo===null?photo===null:typeof photo==='string'&&s.choices.some(([id])=>id===photo));
}
