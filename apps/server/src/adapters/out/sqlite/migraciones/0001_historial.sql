ALTER TABLE `decisiones` ADD `resuelta_en` text;--> statement-breakpoint
-- Las tarjetas que la fase 7 cerró porque el PR se fusionó o se cerró en GitHub quedan "cerradas":
-- resuelta y archivada son solo elecciones de Johan en la bandeja.
UPDATE `decisiones` SET
	`estado` = 'cerrada',
	`datos` = json_set(`datos`, '$.estado', 'cerrada', '$.resultado',
		CASE json_extract(`datos`, '$.eleccion') WHEN 'fusionado_en_github' THEN 'Fusionado en GitHub.' ELSE 'Cerrado en GitHub sin fusionar.' END)
WHERE json_extract(`datos`, '$.eleccion') IN ('fusionado_en_github', 'cerrado_en_github');
--> statement-breakpoint
UPDATE `decisiones` SET `resuelta_en` = json_extract(`datos`, '$.resueltaEn');
