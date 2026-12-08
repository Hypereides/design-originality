# Credits

`stockColours.json` holds colour values from these kits, so the check can tell when a colour is theirs. No code from
them is included. The values come from their published files, under their licences:

| Set | Source | Licence |
|---|---|---|
| Tailwind 3 | tailwindcss 3.4.17, `lib/public/colors.js`. Copyright (c) Tailwind Labs, Inc. | MIT |
| Tailwind 4 | tailwindcss 4.1.11, `theme.css`. Copyright (c) Tailwind Labs, Inc. | MIT |
| Radix Colors | @radix-ui/colors 3.0.0. Copyright (c) 2021 Radix | MIT |
| Ant Design | @ant-design/colors 8.0.1. Copyright (c) 2018-present Ant UED | MIT |
| Open Color and Mantine | open-color 1.9.1, copyright (c) 2016 heeyeun; @mantine/core 9.9.0, copyright (c) 2021 Vitaly Rtishchev | MIT |
| Chakra UI 2 | @chakra-ui/theme 3.4.6. Copyright (c) 2019 Segun Adebayo | MIT |
| DaisyUI 5 | daisyui 5.8.3. Copyright (c) 2020 Pouya Saadeghi | MIT |
| shadcn/ui Tailwind 3 themes | shadcn-ui/ui, `apps/v4/registry/_legacy-base-colors.ts`. Copyright (c) 2023 shadcn | MIT |
| Bootstrap 5 | Bootstrap's default theme colours. Copyright (c) 2011-2024 The Bootstrap Authors | MIT |
| Material 2, Material 3 baseline | Google's published Material Design colours | Apache 2.0 (Google's Material code) |
| iOS system | Apple's Human Interface Guidelines | documented values |
| CSS named colours | the CSS Color specification (W3C) | standard |

Flat UI, fitness-app staples and AI products are colours picked by eye from what those looks use, marked "(approx.)"
where they are approximations.

Each kit's MIT licence is the same text as this project's [LICENSE](LICENSE), with the kit's copyright line from the
table in place of this project's.

CIEDE2000 follows Sharma, Wu and Dalal, "The CIEDE2000 Color-Difference Formula" (2005); the tests check it against
their published pairs.
