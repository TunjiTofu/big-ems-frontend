import type { OrgNode, OrgNodeKind } from "@/lib/api/types";

type Seed = {
  id: string;
  name: string;
  kind: OrgNodeKind;
  template?: OrgNode["template"];
  shiftBased?: boolean;
  children?: Seed[];
};

const department = (id: string, name: string): Seed => ({ id, name, kind: "department" });

/** Department names are samples. The seven units and their templates come from the blueprint. */
const TREE: Seed[] = [
  {
    id: "big",
    name: "Babcock Investment Group",
    kind: "division",
    children: [
      {
        id: "supermarket",
        name: "Supermarket",
        kind: "unit",
        template: "Retail",
        children: [
          department("sm-sales-floor", "Sales floor"),
          department("sm-checkout", "Checkout"),
          department("sm-stockroom", "Stockroom"),
        ],
      },
      {
        id: "restaurants",
        name: "Restaurants",
        kind: "unit",
        template: "Food service",
        shiftBased: true,
        children: [
          department("rs-kitchen", "Kitchen"),
          department("rs-service", "Dining service"),
          department("rs-bakery", "Bakery"),
        ],
      },
      {
        id: "guest-house",
        name: "Guest house",
        kind: "unit",
        template: "Hospitality",
        shiftBased: true,
        children: [
          department("gh-front-desk", "Front desk"),
          department("gh-housekeeping", "Housekeeping"),
          department("gh-kitchen", "Kitchen and bar"),
        ],
      },
      {
        id: "block-industry",
        name: "Block industry",
        kind: "unit",
        template: "Manufacturing",
        children: [
          department("bl-production", "Production"),
          department("bl-dispatch", "Dispatch"),
        ],
      },
      {
        id: "water-industry",
        name: "Water industry",
        kind: "unit",
        template: "Manufacturing",
        children: [
          department("wt-bottling", "Bottling"),
          department("wt-quality", "Quality control"),
        ],
      },
      {
        id: "food-outlets",
        name: "Food sales outlets",
        kind: "unit",
        template: "Food service",
        shiftBased: true,
        children: [
          department("fo-outlet-1", "Outlet 1"),
          department("fo-outlet-2", "Outlet 2"),
        ],
      },
      {
        id: "bookshop",
        name: "Bookshop",
        kind: "unit",
        template: "Retail",
        children: [
          department("bk-books", "Books"),
          department("bk-stationery", "Stationery"),
        ],
      },
      {
        // Not a real unit. Kept without staff to test empty screens (section 15).
        id: "sample-unit",
        name: "Sample unit (empty)",
        kind: "unit",
        children: [department("su-department", "Sample department")],
      },
      { id: "group-office", name: "Group office", kind: "office" },
      { id: "central-store", name: "Central store", kind: "office" },
    ],
  },
  {
    // The simple list of university departments that may raise and sign guest vouchers.
    id: "university",
    name: "University departments",
    kind: "university",
    children: [
      {
        id: "sample-school",
        name: "Sample school",
        kind: "school",
        children: [
          department("sample-dept-a", "Sample department A"),
          department("sample-dept-b", "Sample department B"),
        ],
      },
      // Sits outside any school, so it has no Dean.
      department("sample-admin-office", "Sample administrative office"),
    ],
  },
];

function flatten(seeds: Seed[], parent: OrgNode | null): OrgNode[] {
  return seeds.flatMap((seed) => {
    const node: OrgNode = {
      id: seed.id,
      parentId: parent?.id ?? null,
      path: parent ? `${parent.path}.${seed.id}` : seed.id,
      kind: seed.kind,
      name: seed.name,
      template: seed.template ?? null,
      shiftBased: seed.shiftBased ?? parent?.shiftBased ?? false,
    };
    return [node, ...flatten(seed.children ?? [], node)];
  });
}

export const seedOrgNodes = (): OrgNode[] => flatten(TREE, null);
