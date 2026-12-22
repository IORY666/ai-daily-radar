import { cache } from "react";
import { prisma } from "@/lib/db";

export const DEMO_USER_ID = "usr_demo";

export const getCurrentUser = cache(async () => {
  const user = await prisma.user.findUnique({
    where: { id: DEMO_USER_ID },
    include: { preference: true },
  });
  if (user) return user;
  return prisma.user.upsert({
    where: { id: DEMO_USER_ID },
    update: {},
    create: {
      id: DEMO_USER_ID,
      name: "林墨",
      email: "demo@aipulse.local",
      role: "ADMIN",
      preference: {
        create: {
          topicsJson: JSON.stringify(["大模型", "Agent", "编程", "开源项目", "多模态", "产品设计"]),
          level: "INTERMEDIATE",
          typeRatiosJson: JSON.stringify({ EVENT: 0.4, PROJECT: 0.35, TIP: 0.25 }),
          readingMinutes: 15,
          timezone: "Asia/Shanghai",
          digestTime: "09:00",
          frequency: "DAILY",
          deliveryMode: "DIGEST",
          channelsJson: JSON.stringify(["inapp"]),
          email: "demo@aipulse.local",
          onboardingComplete: true,
        },
      },
    },
    include: { preference: true },
  });
});
