# Fonts for the PDF résumé

Hanken Grotesk 3.013, by the Hanken Grotesk Project Authors
(https://github.com/marcologous/hanken-grotesk), under the SIL Open Font License 1.1
(https://openfontlicense.org). The copyright and licence notices stay in each file's name table.

These are static cuts of the variable font at the weights `public/resume.html` uses, so
XeLaTeX can load them by file: 400 for text, 660 for bold, 720 for titles and 780 for the name.
They were cut with fontTools' instancer and renamed `Hanken Grotesk W<weight>`.
The web page loads the variable font itself, subset to Latin, from `public/fonts/hanken-grotesk.woff2`.
