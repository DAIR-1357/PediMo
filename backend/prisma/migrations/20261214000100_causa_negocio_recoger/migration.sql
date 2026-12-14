-- Solo en los que el cliente recoge en el local. A domicilio, la falla del negocio se cobra con un reembolso.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_causa_negocio_check"
  CHECK ("causaCancelacion" IS DISTINCT FROM 'NEGOCIO' OR "tipoEntrega" = 'RECOGER');
