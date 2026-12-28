# Third-party notices

Owwy carries work by other people. Their licences are reproduced here in full,
which is what those licences ask for.

---

## Pearl — SwiftUI app templates

`lib/pearl.ts` is a TypeScript port of `DesignSystem/PearlLight.swift` and
`Views/Components/PearlShade.swift` from **Pearl**, one of Bryl Lim's SwiftUI
app templates: <https://github.com/bryllim/swiftui-app-templates>

`components/pearl/month-line.tsx` and `components/pearl/pearl.tsx` are
rebuilt from the same project's `SpendingLine`, `SpendingDrawing` and
`GrowingPearl`, and `lib/finance/month-line.ts` follows the shape of its
`MonthOutlook`. The fonts, colours, layouts and artwork of that project are
not used here.

```
MIT License

Copyright (c) 2026 Bryl Lim

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## Everything else

Runtime dependencies keep their own licences inside `node_modules`; the
notable ones are MIT (React, Next.js, Dexie, Radix UI, lucide-react, Motion,
Tesseract.js, zod, Capacitor) and the SIL Open Font License 1.1 for the
bundled typefaces, Plus Jakarta Sans and Fraunces.
