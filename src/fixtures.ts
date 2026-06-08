import type { DsarBoard } from "./dsar/types";

export const fixtureBoards: DsarBoard[] = [
  {
    id: "board-requests",
    name: "GDPR Requests",
    workspaceName: "Operations",
    columns: [
      { id: "person_email", title: "Email", type: "email" },
      { id: "phone", title: "Phone", type: "phone" },
      { id: "crm_mirror", title: "CRM Mirror", type: "mirror" },
      { id: "crm_link", title: "CRM Link", type: "board_relation" },
      { id: "status", title: "Status", type: "status" }
    ],
    items: [
      {
        id: "item-101",
        name: "Deletion request - Maria Keller",
        url: "https://radom-force.monday.com/boards/100/pulses/101",
        groupTitle: "Open DSARs",
        columnValues: [
          { id: "person_email", title: "Email", type: "email", text: "maria@example.com" },
          { id: "phone", title: "Phone", type: "phone", text: "+49 171 555 0199" },
          {
            id: "crm_mirror",
            title: "CRM Mirror",
            type: "mirror",
            displayValue: "Maria Keller / Contract 44 / maria@example.com",
            mirroredItems: [{ linkedItem: { id: "crm-44", name: "Maria Keller" }, valueText: "maria@example.com" }]
          },
          {
            id: "crm_link",
            title: "CRM Link",
            type: "board_relation",
            displayValue: "Maria Keller",
            linkedItems: [{ id: "crm-44", name: "Maria Keller" }]
          },
          { id: "status", title: "Status", type: "status", text: "Waiting on legal" }
        ],
        updates: [
          {
            id: "update-9001",
            text: "Maria asked support to erase her records after cancelling the pilot.",
            createdAt: "2026-06-07T12:20:00Z"
          }
        ],
        subitems: [
          {
            id: "subitem-501",
            name: "Confirm Maria Keller export scope",
            columnValues: [
              { id: "sub_email", title: "Requester email", type: "email", text: "maria@example.com" },
              { id: "sub_note", title: "Note", type: "long_text", text: "Phone confirmation: +49 171 555 0199" }
            ]
          }
        ]
      },
      {
        id: "item-102",
        name: "Access request - Lukas Brandt",
        groupTitle: "Open DSARs",
        columnValues: [
          { id: "person_email", title: "Email", type: "email", text: "lukas@example.com" },
          { id: "status", title: "Status", type: "status", text: "In review" }
        ],
        updates: [{ id: "update-9002", text: "Waiting for identity check.", createdAt: "2026-06-08T08:00:00Z" }]
      }
    ]
  },
  {
    id: "board-crm",
    name: "Customer CRM",
    workspaceName: "Revenue",
    columns: [
      { id: "email", title: "Primary email", type: "email" },
      { id: "contract", title: "Contract", type: "text" }
    ],
    items: [
      {
        id: "crm-44",
        name: "Maria Keller",
        url: "https://radom-force.monday.com/boards/200/pulses/44",
        groupTitle: "Customers",
        columnValues: [
          { id: "email", title: "Primary email", type: "email", text: "maria@example.com" },
          { id: "contract", title: "Contract", type: "text", text: "Contract 44 contains Maria Keller as billing contact." }
        ],
        updates: [{ id: "update-1200", text: "Renewal cancelled by Maria.", createdAt: "2026-05-30T16:00:00Z" }]
      }
    ]
  }
];
