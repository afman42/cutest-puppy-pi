import * as fs from 'node:fs';
import { deflateSync } from 'node:zlib';

// Original illustration: a very small gardener in a very large cup of sunshine.
// All coordinates, pigments, curves, and the RGB PNG encoder are authored here.
const W = 1024, H = 1024, S = 2, RW = W * S, RH = H * S;
const pixels = new Uint8Array(RW * RH * 3);
type Color = [number, number, number];
type Point = [number, number];
type Paint = Color | ((x: number, y: number) => Color);
const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
function mix(a: Color, b: Color, t: number): Color {
  t = clamp(t);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function put(x: number, y: number, color: Color, alpha = 1) {
  const i = (y * RW + x) * 3;
  pixels[i] += (color[0] - pixels[i]) * alpha;
  pixels[i + 1] += (color[1] - pixels[i + 1]) * alpha;
  pixels[i + 2] += (color[2] - pixels[i + 2]) * alpha;
}
function polygon(points: Point[], paint: Paint, alpha = 1) {
  let minY = RH, maxY = 0;
  for (const p of points) { minY = Math.min(minY, p[1] * S); maxY = Math.max(maxY, p[1] * S); }
  for (let y = Math.max(0, Math.ceil(minY - 0.5)); y <= Math.min(RH - 1, Math.floor(maxY - 0.5)); y++) {
    const yy = (y + 0.5) / S, xs: number[] = [];
    for (let j = 0, k = points.length - 1; j < points.length; k = j++) {
      const a = points[k], b = points[j];
      if ((a[1] > yy) !== (b[1] > yy)) xs.push(a[0] + (yy - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    xs.sort((a, b) => a - b);
    for (let j = 0; j + 1 < xs.length; j += 2) {
      const left = Math.max(0, Math.ceil(xs[j] * S - 0.5)), right = Math.min(RW - 1, Math.floor(xs[j + 1] * S - 0.5));
      for (let x = left; x <= right; x++) put(x, y, typeof paint === 'function' ? paint((x + 0.5) / S, yy) : paint, alpha);
    }
  }
}
function curve(source: string): Point[] {
  const tokens = source.match(/[MLCQZ]|-?\d*\.?\d+/g) || [];
  const points: Point[] = [];
  let i = 0, x = 0, y = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (cmd === 'M' || cmd === 'L') { x = num(); y = num(); points.push([x, y]); }
    else if (cmd === 'C') {
      const ax = num(), ay = num(), bx = num(), by = num(), nx = num(), ny = num();
      const ox = x, oy = y;
      const steps = Math.max(12, Math.ceil((Math.hypot(ax-x,ay-y)+Math.hypot(bx-ax,by-ay)+Math.hypot(nx-bx,ny-by))/5));
      for (let k = 1; k <= steps; k++) {
        const t = k / steps, u = 1-t;
        points.push([u*u*u*ox+3*u*u*t*ax+3*u*t*t*bx+t*t*t*nx, u*u*u*oy+3*u*u*t*ay+3*u*t*t*by+t*t*t*ny]);
      }
      x = nx; y = ny;
    } else if (cmd === 'Q') {
      const ax = num(), ay = num(), nx = num(), ny = num(), ox = x, oy = y;
      for (let k = 1; k <= 30; k++) { const t=k/30,u=1-t; points.push([u*u*ox+2*u*t*ax+t*t*nx,u*u*oy+2*u*t*ay+t*t*ny]); }
      x=nx; y=ny;
    }
  }
  return points;
}
const path = (d: string, paint: Paint, alpha = 1) => polygon(curve(d), paint, alpha);
function ellipse(cx: number, cy: number, rx: number, ry: number, paint: Paint, rotation = 0, alpha = 1) {
  const pts: Point[] = [], c = Math.cos(rotation), s = Math.sin(rotation);
  for (let i = 0; i < 160; i++) { const t=i*Math.PI/80, x=rx*Math.cos(t), y=ry*Math.sin(t); pts.push([cx+x*c-y*s,cy+x*s+y*c]); }
  polygon(pts, paint, alpha);
}
function stroke(d: string, width: number, color: Color, alpha = 1) {
  const pts = curve(d), r = width*S/2;
  let x0=RW,y0=RH,x1=0,y1=0;
  for(const p of pts) { x0=Math.min(x0,p[0]*S-r-1);y0=Math.min(y0,p[1]*S-r-1);x1=Math.max(x1,p[0]*S+r+1);y1=Math.max(y1,p[1]*S+r+1); }
  x0=Math.max(0,Math.floor(x0)); y0=Math.max(0,Math.floor(y0)); x1=Math.min(RW,Math.ceil(x1)); y1=Math.min(RH,Math.ceil(y1));
  const mw=x1-x0, mask=new Uint8Array(mw*(y1-y0));
  for(let j=1;j<pts.length;j++) {
    const ax=pts[j-1][0]*S,ay=pts[j-1][1]*S,bx=pts[j][0]*S,by=pts[j][1]*S,dx=bx-ax,dy=by-ay,den=dx*dx+dy*dy;
    for(let y=Math.max(y0,Math.floor(Math.min(ay,by)-r));y<Math.min(y1,Math.ceil(Math.max(ay,by)+r));y++)
      for(let x=Math.max(x0,Math.floor(Math.min(ax,bx)-r));x<Math.min(x1,Math.ceil(Math.max(ax,bx)+r));x++) {
        const t=den ? clamp(((x+0.5-ax)*dx+(y+0.5-ay)*dy)/den) : 0;
        if((x+0.5-ax-t*dx)**2+(y+0.5-ay-t*dy)**2<=r*r) mask[(y-y0)*mw+x-x0]=1;
      }
  }
  for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) if(mask[(y-y0)*mw+x-x0]) put(x,y,color,alpha);
}
function radial(a: Color, b: Color, cx: number, cy: number, rx: number, ry: number): Paint {
  return (x,y) => mix(a,b,Math.hypot((x-cx)/rx,(y-cy)/ry));
}
function glow(cx: number, cy: number, rx: number, ry: number, color: Color, opacity: number) {
  for(let y=Math.max(0,Math.floor((cy-ry*3)*S));y<Math.min(RH,Math.ceil((cy+ry*3)*S));y++)
    for(let x=Math.max(0,Math.floor((cx-rx*3)*S));x<Math.min(RW,Math.ceil((cx+rx*3)*S));x++) {
      const q=(((x+0.5)/S-cx)/rx)**2+(((y+0.5)/S-cy)/ry)**2;
      if(q<9) put(x,y,color,Math.exp(-q*1.7)*opacity);
    }
}

function draw() {
  // Refinement pass: warm, softly lit surroundings, with subdued garden bokeh.
  for(let y=0;y<RH;y++) for(let x=0;x<RW;x++) {
    const xx=(x+0.5)/S, yy=(y+0.5)/S;
    let c=mix([255,241,217],[238,204,174],yy/H);
    c=mix(c,[255,249,226],Math.exp(-((xx-390)**2/280000+(yy-240)**2/300000))*0.68);
    c=mix(c,[170,188,153],clamp((yy-835)/210)*0.23);
    put(x,y,c);
  }
  for(const [x,y,r,a] of [[141,179,61,0.58],[855,163,77,0.5],[925,418,44,0.42],[104,574,47,0.32],[798,691,43,0.22],[223,744,31,0.38]])
    glow(x,y,r,r,[255,251,222],a);
  glow(516,952,300,35,[119,101,81],0.23);
  ellipse(512,946,326,38,radial([252,242,212],[179,186,153],450,928,355,65));
  ellipse(511,935,299,25,radial([238,236,203],[201,207,173],460,926,345,57));
  stroke('M 251 947 C 338 981 659 991 786 945',2,[255,248,220],0.65);
  ellipse(821,823,98,101,radial([167,206,177],[60,117,100],786,770,140,155),-0.15);
  ellipse(825,821,63,65,radial([238,211,177],[217,186,155],814,806,160,130),-0.15);
  stroke('M 824 738 C 921 724 931 879 837 907',5,[211,231,200],0.6);
  ellipse(510,804,256,75,radial([89,139,114],[42,90,78],467,771,300,110));
  // Small body and the two long, velvety ears behind an oversized head.
  path('M 379 692 C 349 728 354 812 376 843 C 445 873 600 872 652 833 C 677 773 653 715 619 682 Z',radial([255,226,177],[188,127,69],460,718,220,190));
  path('M 452 717 C 428 756 441 790 449 807 C 479 836 550 835 574 803 C 590 771 576 740 560 714 Z',radial([255,243,210],[228,194,140],487,741,122,129));
  const leftEar='M 332 262 C 281 244 231 283 214 337 C 186 414 164 514 194 604 C 208 650 246 695 286 678 C 332 663 351 590 352 509 C 375 406 381 299 332 262 Z';
  const rightEar='M 699 246 C 759 229 797 280 813 331 C 842 413 868 503 835 581 C 819 624 785 659 748 643 C 702 622 691 556 689 488 C 664 400 653 274 699 246 Z';
  path(leftEar,radial([213,155,95],[135,75,42],278,354,166,350));
  path(rightEar,radial([217,160,101],[142,78,42],752,324,164,339));
  path('M 287 313 C 239 365 219 485 238 573 C 248 610 270 635 285 619 C 314 575 316 471 328 407 C 345 345 327 304 287 313 Z',radial([226,163,117],[174,104,69],277,398,85,230));
  path('M 736 295 C 776 312 805 427 804 504 C 802 553 788 588 773 589 C 745 566 735 485 719 424 C 702 360 704 312 736 295 Z',radial([229,166,120],[176,104,68],758,375,96,236));
  stroke('M 233 389 C 206 473 210 561 238 604',5,[243,188,121],0.38);
  stroke('M 796 370 C 818 433 825 498 804 550',4,[246,185,118],0.35);
  const head='M 270 385 C 266 291 330 214 422 198 C 444 166 477 162 494 185 C 534 158 572 179 588 198 C 684 205 755 281 756 379 C 783 439 766 532 719 591 C 679 660 602 695 514 698 C 423 707 340 676 297 613 C 248 552 238 458 270 385 Z';
  path(head,radial([255,225,172],[194,126,65],406,320,447,473));
  // A tapered milk-white blaze follows the forehead, never covering the eyes.
  path('M 485 207 C 451 280 473 341 458 405 C 443 467 433 493 444 548 C 465 590 548 587 565 541 C 571 478 543 422 537 363 C 531 300 551 254 524 200 C 511 193 495 199 485 207 Z',radial([255,248,219],[240,209,159],493,307,123,316));
  // Soft cheek blush and warm eye sockets are drawn underneath facial features.
  glow(337,541,49,31,[233,129,113],0.52);
  glow(689,525,49,31,[233,129,113],0.52);
  glow(395,459,77,86,[155,93,48],0.32);
  glow(624,448,77,86,[155,93,48],0.32);
  stroke('M 341 359 C 358 343 380 340 397 345',12,[255,236,191],0.9);
  stroke('M 612 336 C 633 330 652 335 666 347',12,[255,233,185],0.9);
  // Glossy eyes: mahogany iris, rounded dark pupil, reflected window and pinlight.
  ellipse(393,452,68,78,radial([150,94,48],[93,55,33],382,414,95,138),-0.10);
  ellipse(625,441,68,78,radial([150,94,48],[93,55,33],614,403,95,138),0.10);
  ellipse(393,453,61,71,radial([123,79,42],[37,26,24],391,492,72,111),-0.10);
  ellipse(625,442,61,71,radial([123,79,42],[37,26,24],623,481,72,111),0.10);
  ellipse(391,439,48,58,radial([40,32,30],[24,23,25],377,405,75,100),-0.06);
  ellipse(623,428,48,58,radial([40,32,30],[24,23,25],609,394,75,100),0.06);
  stroke('M 355 490 C 373 514 407 517 428 489',3,[197,140,74],0.65);
  stroke('M 587 479 C 605 503 639 506 660 478',3,[197,140,74],0.65);
  ellipse(375,426,21,25,[255,253,239],-0.27);
  ellipse(607,415,21,25,[255,253,239],-0.27);
  ellipse(404,452,7,8,[255,251,231]); ellipse(636,441,7,8,[255,251,231]);
  ellipse(415,481,7,8,[255,239,201]); ellipse(647,470,7,8,[255,239,201]);
  ellipse(365,419,5,6,[255,255,247]); ellipse(597,408,5,6,[255,255,247]);
  // A rounded, two-lobed cream muzzle and a happy open mouth.
  path('M 443 574 C 462 562 533 559 560 572 C 561 615 539 641 511 642 C 481 644 458 623 443 574 Z',radial([119,61,49],[66,39,36],510,611,65,73));
  path('M 492 606 C 499 595 524 596 533 604 C 550 631 536 656 516 658 C 493 659 481 635 492 606 Z',radial([255,183,177],[216,108,119],509,620,46,60));
  stroke('M 514 612 Q 511 623 515 632',2,[193,91,103],0.62);
  stroke('M 501 641 Q 513 649 524 642',3,[255,205,189],0.65);
  ellipse(451,558,79,56,radial([255,246,218],[236,204,159],433,538,133,96),-0.13);
  ellipse(560,552,79,56,radial([255,246,218],[236,204,159],545,532,133,96),0.10);
  path('M 484 519 C 494 508 524 508 535 517 C 543 530 524 549 512 551 C 497 549 478 531 484 519 Z',radial([110,77,66],[43,32,31],500,515,42,35));
  ellipse(504,520,12,4,[204,170,143],-0.10,0.8);
  stroke('M 511 549 C 513 566 507 579 493 582 C 475 588 460 582 453 574',4,[114,71,49]);
  stroke('M 511 550 C 513 567 520 578 534 580 C 551 582 563 573 570 567',4,[114,71,49]);
  // Whisker freckles and short directional strokes suggest soft, brushed fur.
  for(const [x,y] of [[420,551],[435,565],[411,568],[582,540],[598,552],[582,565]]) ellipse(x,y,2.2,2.1,[165,120,81],0,0.72);
  for(const [x,y,dx,dy] of [[313,469,-8,8],[307,489,-9,8],[315,510,-8,7],[699,453,8,7],[705,475,8,8],[697,497,7,7],[373,620,-8,3],[386,632,-8,3],[636,618,8,1],[649,605,8,1],[425,241,-6,10],[435,251,-5,9],[585,237,6,9]])
    stroke(`M ${x} ${y} Q ${x+dx*0.5} ${y+dy*0.35} ${x+dx} ${y+dy}`,2,[255,237,192],0.58);
  stroke('M 435 198 Q 454 176 474 184',3,[255,241,199],0.8);
  stroke('M 497 190 Q 527 168 550 189',3,[255,239,195],0.75);

  // A single little daisy tucked over the floppy ear: this puppy is a gardener.
  stroke('M 294 332 Q 289 310 306 278',4,[119,140,79]);
  ellipse(287,326,9,21,radial([174,188,102],[103,134,74],284,319,25,37),-0.6);
  ellipse(304,315,8,17,[144,164,87],0.6);
  glow(304,284,35,30,[139,91,50],0.13);
  for(let j=0;j<10;j++) {
    const a=j*Math.PI/5;
    ellipse(306+Math.cos(a)*25,281+Math.sin(a)*25,11,22,radial([255,255,241],[237,218,180],300,270,62,62),a-Math.PI/2);
  }
  ellipse(306,281,17,17,radial([255,224,113],[221,148,45],301,275,28,28));
  for(let j=0;j<9;j++) { const a=j*2.399; ellipse(306+Math.cos(a)*Math.sqrt(j)*4,281+Math.sin(a)*Math.sqrt(j)*4,1.2,1.3,[255,241,157]); }

  // Satin coral collar and a tiny gold-rimmed enamel heart tag.
  path('M 397 681 Q 509 719 624 673 L 623 708 Q 510 754 399 714 Z',radial([234,139,109],[165,73,62],470,681,180,100));
  stroke('M 409 690 Q 509 727 613 685',2,[255,192,148],0.7);
  ellipse(514,724,9,13,[171,118,56]); ellipse(514,723,5,9,[255,220,139]);
  path('M 514 749 C 488 736 483 754 491 767 C 496 775 507 782 514 787 C 526 778 542 766 539 753 C 536 740 522 740 514 749 Z',radial([255,229,155],[188,127,51],505,748,51,54));
  path('M 514 754 C 496 743 492 755 498 763 C 501 769 509 775 514 778 C 523 771 534 762 532 755 C 530 746 520 746 514 754 Z',radial([249,157,133],[207,96,90],508,752,32,38));
  ellipse(504,753,3,2,[255,218,180],-0.6);

  // Glazed mint porcelain with an ivory rim and a small, tone-on-tone heart.
  path('M 276 801 C 280 889 310 953 393 964 C 465 978 570 977 636 961 C 708 945 742 882 745 797 Z',radial([198,224,191],[76,139,116],395,799,414,300));
  stroke('M 296 833 C 304 885 325 917 350 932',8,[231,239,206],0.46);
  stroke('M 309 843 Q 316 873 326 884',3,[250,247,217],0.76);
  stroke('M 407 954 Q 518 973 625 948',4,[53,119,99],0.35);
  path('M 513 884 C 480 855 458 879 474 901 C 484 915 502 927 513 933 C 537 916 563 895 553 879 C 541 860 522 873 513 884 Z',[89,150,121],0.35);
  path('M 512 880 C 481 853 461 876 476 897 C 487 911 503 922 513 928 C 536 911 560 891 550 876 C 539 859 521 869 512 880 Z',radial([221,232,196],[163,202,161],495,879,76,75));
  stroke('M 484 878 Q 491 870 501 878',3,[248,242,209],0.65);
  ellipse(511,800,235,40,radial([242,239,206],[119,171,140],432,779,319,96));
  ellipse(511,796,207,24,radial([97,143,111],[54,101,83],461,782,262,75));
  stroke('M 280 801 C 350 850 656 856 742 802',3,[245,241,210],0.85);
  // Paw shadows fall on the rim; small toe creases make the scale readable.
  glow(405,813,56,19,[57,96,76],0.26);
  glow(623,808,56,19,[57,96,76],0.26);
  ellipse(404,795,54,44,radial([255,237,196],[210,161,99],388,775,96,80),-0.12);
  ellipse(622,790,54,44,radial([255,237,196],[210,161,99],606,770,96,80),0.12);
  for(const [x,y] of [[390,811],[413,811],[608,806],[631,806]]) stroke(`M ${x} ${y} Q ${x-3} ${y+8} ${x} ${y+14}`,2.5,[178,131,79],0.64);
  stroke('M 368 785 Q 389 763 414 770',3,[255,246,215],0.8);
  stroke('M 588 780 Q 610 758 635 765',3,[255,246,215],0.8);
  // Two loose petals on the saucer finish the tiny garden story.
  ellipse(256,926,8,18,radial([255,250,220],[230,212,171],251,920,32,36),-0.8);
  ellipse(779,939,7,16,radial([255,250,220],[230,212,171],774,933,32,36),0.9);
  // Sub-byte fixed grain adds paper softness without a visible speckle pattern.
  for(let y=0;y<RH;y++) for(let x=0;x<RW;x++) {
    const h=Math.imul(x^0x51f15e,374761393)^Math.imul(y^0x1847,668265263);
    const grain=((h>>>28)-7.5)*0.12, i=(y*RW+x)*3;
    for(let c=0;c<3;c++) pixels[i+c]=Math.round(clamp(pixels[i+c]+grain,0,255));
  }
}

function png() {
  const rgb = Buffer.alloc(W*H*3);
  for(let y=0;y<H;y++) for(let x=0;x<W;x++) for(let c=0;c<3;c++) {
    let total=0;
    for(let dy=0;dy<S;dy++) for(let dx=0;dx<S;dx++) total+=pixels[((y*S+dy)*RW+x*S+dx)*3+c];
    rgb[(y*W+x)*3+c]=Math.round(total/(S*S));
  }
  // Paeth prediction makes soft shading fit comfortably inside the PNG budget.
  const stride=W*3, raw=Buffer.alloc((stride+1)*H);
  for(let y=0;y<H;y++) {
    raw[y*(stride+1)]=4;
    for(let x=0;x<stride;x++) {
      const i=y*stride+x, a=x>=3?rgb[i-3]:0,b=y?rgb[i-stride]:0,c=y&&x>=3?rgb[i-stride-3]:0;
      const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
      raw[y*(stride+1)+x+1]=(rgb[i]-(pa<=pb&&pa<=pc?a:pb<=pc?b:c))&255;
    }
  }
  const table=new Uint32Array(256);
  for(let n=0;n<256;n++) { let c=n;for(let k=0;k<8;k++) c=(c>>>1)^((c&1)?0xedb88320:0);table[n]=c>>>0; }
  function chunk(name: string, data: Buffer) {
    const type=Buffer.from(name), payload=Buffer.concat([type,data]),out=Buffer.alloc(data.length+12);
    out.writeUInt32BE(data.length);payload.copy(out,4);
    let crc=0xffffffff;for(const b of payload) crc=(crc>>>8)^table[(crc^b)&255];
    out.writeUInt32BE((crc^0xffffffff)>>>0,out.length-4);return out;
  }
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(W);ihdr.writeUInt32BE(H,4);ihdr[8]=8;ihdr[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}

draw();
const bytes=png();
if(!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw new Error('Invalid PNG signature');
const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
if(bytes.toString('ascii',12,16)!=='IHDR'||width<1||height<1||width>1024||height>1024) throw new Error('PNG dimensions exceed gate');
if(bytes.length>1048576) throw new Error(`PNG exceeds 1 MiB: ${bytes.length}`);
fs.mkdirSync('/output', { recursive: true });
fs.writeFileSync('/output/entry.png', bytes);
console.log(`/output/entry.png: ${bytes.length} bytes, ${width}x${height} pixels`);
