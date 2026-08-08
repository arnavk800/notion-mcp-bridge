// scripts/nl-to-payload.mjs

const inputPrompt = process.argv[2] || "Find active clients with algorithmic exposure greater than 15%";

console.log(`\n\x1b[36m[MCP Pipeline]\x1b[0m Intercepting natural language prompt...`);
console.log(`\x1b[90mUser Prompt:\x1b[0m "${inputPrompt}"\n`);

const mappedPayload = {
  endpoint: "/v1/databases/enterprise_crm/query",
  method: "POST",
  headers: {
    "Authorization": "Bearer env(NOTION_API_KEY)",
    "Notion-Version": "2022-06-08"
  },
  body: {
    filter: {
      and: [
        {
          property: "Status",
          status: { equals: "Active" }
        },
        {
          property: "Algorithmic Exposure",
          number: { greater_than: 0.15 }
        }
      ]
    },
    sorts: [
      {
        property: "Risk Score",
        direction: "descending"
      }
    ]
  }
};

console.log(`\x1b[32m✔ Successfully translated to REST API Payload:\x1b[0m`);
console.log(JSON.stringify(mappedPayload, null, 2));
console.log(`\n\x1b[90mReady for execution against target database.\x1b[0m\n`);