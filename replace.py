# -*- coding: utf-8 -*-
import sys
f = r'E:\SALGES\SALGES_Desktop\app\admin\clients\page.tsx'
c = open(f, 'r', encoding='utf-8').read()
c = c.replace('colis: ' + chr(39) + '18 caisses (Danone UHT + Yaourt)' + chr(39), 'packaging: ' + chr(39) + '18 صناديق (Danone UHT + Yaourt)' + chr(39))
c = c.replace('colis: ' + chr(39) + '24 caisses (Raibi + Moufid)' + chr(39), 'packaging: ' + chr(39) + '24 صناديق (Raibi + Moufid)' + chr(39))
c = c.replace('colis: ' + chr(39) + '12 caisses (Lait pasteurisé)' + chr(39), 'packaging: ' + chr(39) + '12 صناديق (Lait pasteurisé)' + chr(39))
c = c.replace('<th className=" p-2\>Colisage / Détail</th>', '<th className=\p-2\>التغليف / Colisage</th>')
c = c.replace('<td className=\p-2 font-sans text-slate-600\>{liv.colis}</td>', '<td className=\p-2 font-sans text-slate-600\>{liv.packaging}</td>')
open(f, 'w', encoding='utf-8').write(c)
print('Done')
