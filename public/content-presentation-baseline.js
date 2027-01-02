// Reviewed local Mill Creek media only; no user-supplied URLs or uploads.
export const PRESENTATION_VERSION = "presentation-v2-bright-review";
export const PHOTO_CHOICES = Object.freeze({
  "home": [
    [
      "blue-loop.webp",
      "UTV on the Blue Loop route"
    ],
    [
      "campground-overview.webp",
      "Aerial view of Mill Creek Outfitters"
    ],
    [
      "trailhead-rides.webp",
      "UTVs and riders at the trailhead"
    ]
  ],
  "lodging": [
    [
      "campground-overview.webp",
      "Aerial view of the Mill Creek campground"
    ],
    [
      "cabin-row.webp",
      "Cabins on the Mill Creek property"
    ],
    [
      "campgrounds-dusk.webp",
      "Mill Creek Outfitters campground at dusk"
    ]
  ],
  "cabins": [
    [
      "deluxe-double-queen-example.webp",
      "Example of a double-queen cabin interior at Mill Creek"
    ],
    [
      "cabin.webp",
      "Porch of a Mill Creek cabin"
    ],
    [
      "deluxe-single-queen-example.webp",
      "Single-queen cabin category photo"
    ],
    [
      "bunk-cabin-example.webp",
      "Bunk cabin category photo"
    ],
    [
      "rustic-cabin-example.webp",
      "Rustic cabin category photo"
    ]
  ],
  "camping-and-rv-sites": [
    [
      "campground-overview.webp",
      "Aerial view of the campground"
    ],
    [
      "full-hookup-example.webp",
      "Full-hookup RV site example"
    ],
    [
      "water-electric-example.webp",
      "Water and electric site example"
    ]
  ],
  "utv-rentals": [
    [
      "utv-rental-fleet.webp",
      "Mill Creek Kawasaki UTV fleet"
    ],
    [
      "trailhead-rides.webp",
      "UTVs and riders at the trailhead"
    ]
  ],
  "guided-tours": [
    [
      "trailhead-rides.webp",
      "UTVs at the trailhead"
    ],
    [
      "blue-loop.webp",
      "UTV above a waterfall"
    ],
    [
      "frog.webp",
      "Waterfall in the Ozarks"
    ],
    [
      "mountain.webp",
      "Waterfall along the Mountain Fork Creek route"
    ],
    [
      "oark.webp",
      "Historic Oark store"
    ],
    [
      "bigfoot-ride.webp",
      "Tracks photographed along the route"
    ]
  ],
  "about": [
    [
      "campgrounds-dusk.webp",
      "The Mill Creek property in the Ozarks"
    ],
    [
      "campground-overview.webp",
      "Aerial view of Mill Creek Outfitters"
    ],
    [
      "cabin-row.webp",
      "Cabins on the Mill Creek property"
    ]
  ],
  "food-and-essentials": [
    [
      "campground-overview.webp",
      "Mill Creek Campground"
    ],
    [
      "campgrounds-dusk.webp",
      "Mill Creek Outfitters campground at dusk"
    ]
  ],
  "ride-your-own": [
    [
      "trailhead-rides.webp",
      "Riding group at the trailhead"
    ],
    [
      "blue-loop.webp",
      "UTV above a waterfall"
    ],
    [
      "frog.webp",
      "Waterfall in the Ozarks"
    ]
  ],
  "group-tours": [
    [
      "trailhead-rides.webp",
      "Riders and UTVs gathered at the trailhead"
    ],
    [
      "blue-loop.webp",
      "UTV above a waterfall"
    ],
    [
      "frog.webp",
      "Waterfall in the Ozarks"
    ]
  ],
  "things-to-do": [
    [
      "area-valley.webp",
      "Clouds and fog over the Ozark hills"
    ],
    [
      "oark.webp",
      "The historic Oark General Store"
    ]
  ],
  "contact": [
    [
      "campground-overview.webp",
      "Aerial view of Mill Creek Outfitters"
    ],
    [
      "campgrounds-dusk.webp",
      "Mill Creek Outfitters campground at dusk"
    ]
  ],
  "gallery": [
    [
      "creek.webp",
      "Ozark trail waterfall"
    ],
    [
      "blue-loop.webp",
      "UTV above a waterfall"
    ],
    [
      "frog-falls-family.webp",
      "Visitors beside Frog Bayou Falls"
    ]
  ],
  "about-the-property": [
    [
      "campground-overview.webp",
      "Aerial view of Mill Creek Outfitters"
    ],
    [
      "cabin-row.webp",
      "Cabins on the Mill Creek property"
    ],
    [
      "campgrounds-dusk.webp",
      "Mill Creek Outfitters campground at dusk"
    ]
  ],
  "bigfoot-tracks-and-ozark-heritage-tour": [
    [
      "bigfoot-ride.webp",
      "Tracks photographed along the Ozark heritage route"
    ]
  ],
  "ozark-trail-map": [
    [
      "trailhead-rides.webp",
      "Riders preparing for the trails"
    ],
    [
      "blue-loop.webp",
      "UTV above a waterfall"
    ]
  ],
  "ozark-st-francis-national-forest-ohv-trail-system": [
    [
      "blue-loop.webp",
      "A Kawasaki side-by-side beside a waterfall in the Ozarks"
    ],
    [
      "area-valley.webp",
      "Clouds and fog over the Ozark hills"
    ]
  ],
  "mill-creek-ohv-trail-system": [
    [
      "trailhead-rides.webp",
      "Riders and UTVs on a Mill Creek trail"
    ],
    [
      "blue-loop.webp",
      "UTV above a waterfall"
    ]
  ],
  "what-to-wear-utv-rental-ozarks": [
    [
      "archive-utv.webp",
      "Side-by-sides stopped on a wooded trail"
    ],
    [
      "archive-first-ride.webp",
      "Three muddy side-by-sides back at camp"
    ]
  ],
  "beginner-s-guide-what-to-know-before-your-first-utv": [
    [
      "archive-first-ride.webp",
      "Three muddy side-by-sides back at camp"
    ],
    [
      "archive-utv.webp",
      "Side-by-sides stopped on a wooded trail"
    ]
  ],
  "how-to-prepare-your-rv-for-a-trip-to-the-ozarks": [
    [
      "archive-rv.webp",
      "Cabins and an RV at Mill Creek Outfitters"
    ]
  ]
});
export function presentationBaseline(page) {
 const choices=PHOTO_CHOICES[page];
 if (!Object.hasOwn(PHOTO_CHOICES,page)) return null;
 return {hero:choices[0][0],toursVisible:page==='guided-tours'?true:null,choices};
}
export function validPresentation(page,hero,toursVisible) {
 const b=presentationBaseline(page);
 return !!b && typeof hero==='string' && b.choices.some(([id])=>id===hero)
  && (page==='guided-tours'?typeof toursVisible==='boolean':toursVisible===null);
}
