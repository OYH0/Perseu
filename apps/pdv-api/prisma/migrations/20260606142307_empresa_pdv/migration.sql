-- CreateTable
CREATE TABLE "EmpresaPdv" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "grupoNome" TEXT,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmpresaPdv_pkey" PRIMARY KEY ("id")
);
