# Teste de gravação por unidade — 2026-09-18

Execução `20260918-68b0a0` contra o Syonet Grupo AB, usando a API local (`Fastify.inject`), sem publicação ou chamadas à Lambda.

## Resultado

Foram criados 22 clientes novos e 22 oportunidades novas nas 23 unidades acessíveis ao usuário de integração. Cada oportunidade foi consultada após a gravação para confirmar a unidade e o marcador SHA-256 de sua conversa. A unidade 103 permaneceu sem gravação por ausência de mídia DUOTALK compatível com SEMINOVOS WEB.

## Padrão e controles

- Nome `Teste Duotalk <HASH>`, com hash distinto por unidade.
- Telefones de teste distintos, consultados antes de cada gravação; nenhum correspondia a cliente existente.
- `id` e `idConversa` exclusivos por unidade, no formato `teste-unidade-20260918-68b0a0-<companyId>-<HASH>`.
- `dryRun: true` antes da gravação e `dryRun: false` somente após validação.
- `ALLOW_WRITE_TEST=true` e validação por `assertSafeTestLeadPayload` no executor temporário.
- `daysToUpdateOpenEvent: 0`, garantindo uma nova oportunidade por conversa; nenhuma oportunidade anterior foi atualizada.
- Forma de contato WHATSAPP, grupo OPORTUNIDADE e mídia DUOTALK.
- Observação identificada como TESTE DE INTEGRAÇÃO DUOTALK, sem interesse comercial, com unidade e execução.
- Timeout HTTP de 45 segundos e prazo do processamento de 180 segundos somente na execução de teste.
- Nenhum token, senha, cookie ou corpo de autenticação foi registrado neste relatório.

## Registros

| Unidade | Nome da unidade                | Nome do teste        | Telefone do teste | Cliente  | Oportunidade | Tipo               | Resultado                           |
| ------- | ------------------------------ | -------------------- | ----------------- | -------- | ------------ | ------------------ | ----------------------------------- |
| 10      | AB SAN DIEGO ABOLICAO          | Teste Duotalk 1d822f | 5561999920164     | -1070132 | 4316325      | NOVOS WEB          | Criado e verificado                 |
| 11      | AB SAN DIEGO BARRA             | Teste Duotalk 979847 | 5561999996936     | -1070133 | 4316326      | NOVOS WEB          | Criado e verificado                 |
| 17      | AB ABOLIÇÃO VOLKSWAGEN         | Teste Duotalk 1f4aac | 5561999946015     | -1070134 | 4316327      | NOVOS WEB          | Criado e verificado                 |
| 19      | AB INTERCAR MERCEDES BOTAFOGO  | Teste Duotalk 17f48e | 5561999933899     | -1070135 | 4316328      | NOVOS WEB          | Criado e verificado                 |
| 20      | AB MOBARA HONDA JACAREPAGUÁ    | Teste Duotalk cb5101 | 5561999908702     | -1070136 | 4316329      | NOVOS WEB          | Criado e verificado                 |
| 21      | AB MOBARA HONDA BARRA          | Teste Duotalk 4e88a8 | 5561999943288     | -1070137 | 4316330      | NOVOS WEB          | Criado e verificado                 |
| 23      | AB MOBARA HONDA NOVA IGUAÇU    | Teste Duotalk 0615fe | 5561999983476     | -1070138 | 4316331      | NOVOS WEB          | Criado e verificado                 |
| 25      | AB ABOLIÇÃO CAMINHÕES CAXIAS   | Teste Duotalk fb4d56 | 5561999946065     | -1070139 | 4316332      | NOVOS WEB          | Criado e verificado                 |
| 26      | AB GOTLAND VOLVO BARRA         | Teste Duotalk 97871d | 5561999900342     | -1070140 | 4316333      | NOVOS WEB          | Criado e verificado                 |
| 27      | AB GOTLAND VOLVO BOTAFOGO      | Teste Duotalk 22ce75 | 5561999926696     | -1070141 | 4316334      | NOVOS WEB          | Criado e verificado                 |
| 98      | AB SAN DIEGO SÃO CONRADO       | Teste Duotalk 0fd7d6 | 5561999973806     | -1070142 | 4316336      | NOVOS WEB          | Criado e verificado                 |
| 100     | AB BLINDADOS                   | Teste Duotalk bf6217 | 5561999964634     | -1070153 | 4316350      | VEICULOS BLINDADOS | Criado e verificado                 |
| 101     | AB ASSINE & USE                | Teste Duotalk 80fc6f | 5561999919983     | -1070144 | 4316337      | NOVOS WEB          | Criado e verificado                 |
| 102     | AB CONSORCIO                   | Teste Duotalk 583676 | 5561999955989     | -1070154 | 4316351      | CONSORCIO WEB      | Criado e verificado                 |
| 103     | AB SEMINOVOS                   | Teste Duotalk e7202f | 5561999921887     | —        | —            | SEMINOVOS WEB      | Sem gravação: mídia DUOTALK ausente |
| 104     | RIO HARLEY DAVIDSON            | Teste Duotalk 9a361b | 5561999942205     | -1070145 | 4316338      | NOVOS WEB          | Confirmado por conciliação          |
| 107     | BYD ABOLIÇÃO                   | Teste Duotalk 3d3135 | 5561999912298     | -1070146 | 4316341      | NOVOS WEB          | Criado e verificado                 |
| 108     | AB SAN DIEGO RECREIO           | Teste Duotalk ca045b | 5561999926332     | -1070147 | 4316342      | NOVOS WEB          | Criado e verificado                 |
| 109     | AB MARINA TRIUMPH              | Teste Duotalk 2dacec | 5561999987929     | -1070148 | 4316343      | NOVOS WEB          | Criado e verificado                 |
| 110     | AB ABOLIÇÃO CAMINHÕES ITABORAI | Teste Duotalk 1424f7 | 5561999945416     | -1070149 | 4316345      | NOVOS WEB          | Criado e verificado                 |
| 111     | BYD NOVA AMÉRICA               | Teste Duotalk 52b8a2 | 5561999995667     | -1070150 | 4316346      | NOVOS WEB          | Criado e verificado                 |
| 112     | BYD PETRÓPOLIS                 | Teste Duotalk af51c6 | 5561999966558     | -1070151 | 4316347      | NOVOS WEB          | Criado e verificado                 |
| 113     | BYD CAXIAS                     | Teste Duotalk 28b2ba | 5561999994618     | -1070152 | 4316349      | NOVOS WEB          | Criado e verificado                 |

## Exceções observadas

- Unidade 100: NOVOS WEB não estava disponível; o teste foi validado e gravado com VEICULOS BLINDADOS, oferecido pelo catálogo da unidade.
- Unidade 102: NOVOS WEB oferecia apenas a mídia SINDMOBI. O tipo CONSORCIO WEB ofereceu DUOTALK e foi validado e gravado sem alteração nos mapeamentos da aplicação.
- Unidade 103: NOVOS WEB não estava disponível. SEMINOVOS WEB estava disponível, mas sem mídia DUOTALK; ambas as validações falharam antes da gravação. É necessário habilitar a mídia apropriada ou definir outro valor de origem autorizado para concluir o teste nessa unidade.
- Unidade 104: o processamento retornou SYONET_WRITE_REQUIRES_RECONCILIATION. O lote foi interrompido e a consulta posterior confirmou cliente -1070145 e oportunidade 4316338 com unidade e marcador corretos. A gravação não foi repetida.

## Verificações locais

`npm run lint`, `npm run format`, `npm run build` e `npm test` executados com Node 24.13.0. Os 141 testes passaram. O lint exibiu apenas o aviso preexistente sobre `.eslintignore`.
