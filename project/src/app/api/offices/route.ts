import { createBranchCollectionRoutes } from "@/lib/rates/parser";

export const { GET, POST } = createBranchCollectionRoutes("office", "Office");
