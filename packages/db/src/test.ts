import { prisma } from "./index";

async function main() {
  console.log("Creating agent...");

  const agent = await prisma.agent.create({
    data: {
      name: "Travel Concierge",
      memories: {
        create: [
          {
            content: "My travel budget is ₹30,000",
            type: "preference",
          },
          {
            content: "I prefer budget hotels",
            type: "preference",
          },
        ],
      },
    },
    include: {
      memories: true,
    },
  });

  console.log("\nAgent created successfully:");
  console.log(JSON.stringify(agent, null, 2));

  const agents = await prisma.agent.findMany({
    include: {
      memories: true,
    },
  });

  console.log("\nAll agents and their memories:");
  console.log(JSON.stringify(agents, null, 2));
}

main()
  .catch((error) => {
    console.error("Database test failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
