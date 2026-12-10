# J15 (owner 10/12): «للمدارس والجهات» background = real class shot (laptop, a/lap/l6.jpg) in grey, tinted brand petrol, fading into navy.
OBG_CSS='#biz.band{position:relative;overflow:hidden;background:#061A2E}#biz.band::before,#biz.band::after{display:none}#biz .bzbg{position:absolute;top:0;left:0;right:0;height:640px;pointer-events:none;z-index:0;-webkit-mask-image:linear-gradient(180deg,#000 30%,transparent 100%);mask-image:linear-gradient(180deg,#000 30%,transparent 100%)}#biz>.wrap{z-index:1}#biz .oc{background:rgba(6,26,46,.88)}#biz .h2,#biz .lead{text-shadow:0 2px 16px rgba(0,0,0,.7)}'
OBG_DIV='<div class="bzbg" aria-hidden="true" style="background:url(a/lap/l6.jpg) center 50%/cover;filter:grayscale(1) contrast(1.15) brightness(.9);opacity:.5"></div><div class="bzbg" aria-hidden="true" style="background:linear-gradient(180deg,rgba(16,112,144,.55),rgba(6,26,46,.9) 75%)"></div>'
_p15=post2
def post2(h,page):
    h=_p15(h,page)
    if page=='index' and '/*J15*/' not in h:
        t='<section id="biz" class="sec band">'; assert h.count(t)==1
        h=h.replace(t,t+OBG_DIV,1)
        k=h.rfind('</style>',0,h.find('</head>')); h=h[:k]+'/*J15*/'+OBG_CSS+h[k:]
    return h
