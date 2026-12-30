// Independent capsule briefs. The final field records ground truth for the
// evaluator. It is never passed to the recommender or printed on review cards.
const catalog = {};
function garments(category, lines) {
  for (const row of lines.trim().split("\n")) {
    const [code,name,color,formality,style,pattern,facts=""] = row.split("|");
    if (catalog[code]) throw Error(code);
    catalog[code] = {category,name,color,formality,style,pattern,facts:facts.split(" ").filter(Boolean)};
  }
}
garments("tops", `
tee|Slub cotton T-shirt|Cream|casual|boxy|solid
hen|Henley|Olive|casual|slim ribbed
crop|Cropped rugby top|Rust|casual|cropped|colour blocks
camp|Resort collar shirt|Sage Green|smart casual|relaxed linen|palm print
polo|Zip polo|Navy|smart casual|fitted knit
cham|Chambray shirt|Blue|casual|straight
ox|Poplin office shirt|White|formal|fitted|micro checks
silk|Silk blouse|Ivory|formal|draped
tun|Longline tunic|#DFAB60|smart casual|straight
mesh|Mesh jersey|#B4EC11|casual|oversized|graphic
vest|Sleeveless cotton vest|White|casual|fitted
fleece|Winter fleece top|Cream|casual|oversized||heavy
wool|Merino mock neck|Charcoal|smart casual|fine knit
kur|Straight cotton kurta|White|smart casual|straight
ikk|Ikat kurti|Indigo|smart casual|cropped|geometric ikat
sil|Festive silk kurta|Maroon|formal|longline|tonal motifs
ang|Angrakha kurti|#157A83|smart casual|flared|gold border
chi|Chikankari kurta|Ivory||relaxed|tone on tone embroidery
gym|Training singlet|Black|activewear|fitted||sport
run|Running jersey|Cobalt|activewear|breathable||sport
fit|Compression base layer|Grey|activewear|slim||sport
yog|Yoga top|Lavender|activewear|cropped||sport
race|Race day top|#E55424|activewear|mesh|diagonal blocks|sport
art|Art school smock|#E7BEF2|casual|oversized|ink splatter
net|Open crochet shirt|Cream|casual|boxy|open weave
geo|Panelled shirt|#02ABAC|smart casual|asymmetric|large geometric
dot|Tie neck blouse|White|smart casual|cropped|micro dots
`);
garments("bottoms", `
jean|Selvedge jeans|Indigo|casual|straight denim
flare|Flared jeans|Black|casual|high rise denim
cargo|Utility cargos|Olive|casual|wide leg
chin|Pleated chinos|Beige|smart casual|tapered
suit|Suit trousers|Navy|formal|straight
cig|Cigarette trousers|Charcoal|formal|slim|herringbone
sk|Midi skirt|#AD3456|smart casual|pleated
pal|Palazzo pants|Ivory|smart casual|wide leg
sal|Patiala salwar|#D38423|smart casual|relaxed
dh|Draped dhoti pants|Cream|formal|draped
chur|Churidar|White|formal|fitted
py|Pajama trousers|Beige|smart casual|cotton
hot|Linen shorts|Sand|casual|straight
tweed|Winter trousers|Grey|smart casual|heavy wool||heavy
leg|Studio leggings|Purple|activewear|fitted||sport
jog|Track pants|Black|activewear|tapered||sport
short|Training shorts|Navy|activewear|relaxed||sport
bike|Cycling tights|Grey|activewear|fitted||sport
print|Printed culottes|#158CA0|casual|wide leg|large botanical
pop|Parachute pants|Orange|casual|baggy
kilt|Wrap skirt|#913D48|smart casual|asymmetric|tartan
`);
garments("shoes", `
low|Canvas low tops|White|casual|||absorbent
retro|Lifestyle sneakers|Cream|casual
der|Derby shoes|Black|formal
pump|Court heels|Beige|formal
moc|Suede moccasins|Brown|smart casual|||absorbent
boot|Chelsea boots|Brown|smart casual
jut|Embroidered juttis|Gold|formal||embroidery
kol|Kolhapuri sandals|Tan|casual|||open
moj|Leather mojari|Brown|smart casual
rain|Waterproof walking shoes|Black|casual|||dry
gum|Waterproof rain boots|Olive|casual|||dry
slip|Rubber flip flops|Black|casual|||open
beach|Beach thongs|White|formal|||open
slide|Bath slippers|Grey|activewear|||open
cross|Cross-training shoes|Grey|activewear|||sport
road|Running trainers|Orange|activewear|||sport
lift|Lifting shoes|Black|activewear|||sport
sock|Grip socks|Black|activewear|||indoor
hike|Trail boots|Brown|casual
`);
garments("one-piece", `
max|Wrap maxi dress|Teal|smart casual|flowing|small botanical
jump|Belted jumpsuit|Navy|smart casual|wide leg
an|Anarkali|Maroon|formal|flared|zari border
gown|Column gown|Black|formal|fitted
`);
garments("outerwear", `
neh|Nehru jacket|Navy|formal|tailored
blaz|Double breasted blazer|Charcoal|formal|boxy
den|Denim jacket|Blue|casual|cropped
card|Cardigan|Cream|smart casual|chunky knit
shell|Waterproof windbreaker|#4E5B1A|casual
puff|Winter puffer|Black|casual|bulky
cape|Cape|#D07BA2|smart casual|oversized|large plaid
`);
garments("accessories", `
dup|Bandhani dupatta|#BD2859|smart casual||dotted tie dye
stole|Silk stole|#EDA536|formal
bag|Crossbody bag|Brown|casual|leather
scarf|Wool scarf|Rust|smart casual|ribbed
`);

// Each line is a distinct brief and a hand-selected core inventory.
// ! locks an item, ~ marks laundry. No assumed preferred answer.
const groups = {
Everyday:`
college mild Library study group|tee hen jean low
casual hot Beachside breakfast|camp vest hot slip
casual mild Grocery run by bike|tee crop cargo jean retro low
college mild Lab with closed footwear required|cham tee chin jean kol low
outing cold Early morning market|hen fleece cargo jean den card boot retro
casual humid Park picnic|camp tee hot sk kol retro
casual mild School pickup in a favourite tee|!tee jean flare cargo retro low
college mild Campus club photos|polo crop jean chin den low retro
casual cold Weekend bookshop|wool hen flare tweed boot low card
outing mild Gallery afternoon|tun cham sk chin max retro moc
casual hot Courtyard lunch|camp polo hot chin moc retro
college mild First day back|crop hen cargo chin low retro bag
outing windy Waterfront walk|tee vest jean cargo low boot shell
casual mild Last clean everyday separates|hen tee ~camp jean ~cargo low
`,
Tailored:`
formal mild Conference keynote|ox silk suit der
formal mild Reception without dress shoes|ox silk cig retro
work mild Client pitch|ox polo chin suit der moc blaz
dinner mild Bistro anniversary|dot silk sk cig pump moc
smart_casual mild Design studio meeting|cham polo chin flare moc boot
formal mild Black tie invitation|gown silk suit pump der
work cold Winter commute|wool ox tweed suit boot der blaz card
formal mild Evening banquet with formal dress code|ox silk suit beach
formal mild Graduation with one shoe pair in wash|silk ox cig suit ~pump der
smart_casual hot Rooftop networking|camp polo chin pal retro moc
work mild Business casual onboarding|polo cham chin jean blaz low boot
formal mild Ceremony with evening separates|silk ox suit cig pump der gown
dinner windy Terrace dinner with blazer|!blaz silk dot sk chin moc pump
work mild Return to office with strict closed shoes|ox wool suit chin kol der
`,
Indian:`
outing mild Block print bazaar|ikk kur pal jut
smart_casual hot Handloom exhibition|chi kur py moj
formal mild Diwali family portrait|sil kur chur dh jut moj neh
outing mild Holi lunch with friends|kur ikk sal pal kol low dup
work mild Kurti at the office|ikk ang chin pal moc moj
dinner mild Fusion dinner in denim|!jean kur chi ang jut moj retro
formal mild Wedding sangeet|an sil chur dh jut pump dup
outing hot Temple courtyard gathering|chi kur sal py kol moj
college mild Cultural society performance|!dup ikk ang pal jean jut kol
formal mild Nehru jacket reception|!neh sil kur chur dh der jut
casual humid Shopping in a short kurti|ikk ang jean pal kol low
smart_casual mild Handcrafted footwear showcase|!moj chi tun chur chin jean
outing cold Winter craft fair|kur ikk py pal card neh boot moj scarf
dinner mild Contemporary festive layering|ang sil sk pal jut pump stole
`,
Sport:`
gym mild Treadmill intervals|run gym short road
gym mild Strength circuit|fit gym jog lift
gym mild Squat session|fit gym leg jog lift cross
gym hot Outdoor track workout|race run short bike road cross
gym mild Indoor studio workout|yog fit leg jog cross road
gym mild Aerobics class requiring training shoes|gym run short slide
gym mild Free weights in compression kit|!fit short jog lift cross
gym mild Gym with clean backups|run race ~short jog lift road
gym mild Cardio after work|gym polo fit jog chin road boot
gym mild Resistance machines|yog race bike short cross lift
gym mild Indoor cycling|fit run bike leg cross road
gym mild HIIT session requiring training shoes|yog gym leg sock
gym humid Track practice|run race short jog road cross
gym mild First session with a coach|gym run short jog road
`,
Travel:`
outing monsoon Standing water requires waterproof shoes|tee cham jean rain
casual cold Night bus|wool fleece cargo boot
outing monsoon Standing water requires waterproof shoes|camp tee jean cargo moc rain shell
casual hot Desert train ride|tee fleece hot tweed retro kol
outing windy Hilltop picnic|vest hen cargo jean shell den retro boot
casual humid Coastal ferry|vest camp hot jean kol retro
outing cold Mountain arrival|wool tee tweed jean puff card boot hike
outing monsoon Standing water requires waterproof shoes|!polo chin cargo low gum shell
casual hot Airport transit|tee polo jean chin low retro bag
outing mild Trail requires closed footwear|hen tee cargo jean kol hike
outing monsoon Covered station platform|cham tee hot jean low moc
casual cold Cabin weekend|wool fleece cargo tweed card puff hike boot
outing humid Long city walk|camp hen jean hot low retro bag
outing monsoon Standing water requires waterproof shoes|tee hen jean chin ~rain gum low shell
`,
Creative:`
outing mild Mural walk|geo art pop low
casual mild Street photography|net mesh cargo retro
dinner mild Sculptural separates|geo dot kilt pal pump boot
outing mild Indie concert|mesh crop pop print retro boot bag
casual mild Monochrome silhouette exercise|hen wool flare cargo boot low
outing mild Textile festival|net art print kilt moc boot cape
dinner mild Colour block launch party|geo art pop sk pump retro
smart_casual mild Design award drinks|dot geo sk kilt boot pump
college mild Thrift swap|crop net flare cargo retro low den
outing mild Art opening with cape|!cape geo dot jean sk boot low
casual hot Summer crochet|!net cargo hot print low kol
outing mild Graphic capsule|mesh geo flare pop retro boot
dinner cold Layered winter event|dot wool kilt cig card cape boot pump
outing mild Experimental jumpsuit styling|jump max geo pal pump boot bag
`,
};

const climate = {mild:[22,50,5],hot:[36,38,8],humid:[32,88,12],cold:[6,60,10],monsoon:[24,95,24],windy:[18,55,44]};
const extras = ["tee","jean","low","ox","chin","moc","camp","sk","pump","polo","cargo","retro","wool","suit","der","max","card","bag"];
const shades = ["#A03A24","#FAEBD4","#143757","#475A40","#C3A2C7","#414046","#FFD166","#068785","#EB7241","#D4E8EE"];
export const scenarios = Object.entries(groups).flatMap(([group,lines],g)=>lines.trim().split("\n").map((line,i)=>{
  const id = "F"+String(g*14+i+1).padStart(3,"0");
  const [prompt,kit] = line.split("|");
  const [occasion,climateKey,...description] = prompt.split(" ");
  const [temperature,humidity,windSpeed] = climate[climateKey];
  const rain = climateKey==="monsoon";
  const weather = {temperature,humidity,windSpeed,precipitation:rain?12:0,category:rain?"rain":"clear"};
  const brief = description.join(" ");
  const tokens = kit.split(" ");
  const size = i<2 ? "limited" : [5,7,13].includes(i) ? "small" : ["small","medium","large"][i%3];
  const pool = group==="Sport" ? ["fit","leg","cross","race","jog","road","yog","short","lift"] : extras;
  const count = size==="large"?150:size==="medium"?36:tokens.length;
  const facts = {}, locks = [];
  const sparse = [1,6,10,13].includes(i) && occasion!=="formal";
  const inventory = Array.from({length:count},(_,j)=>{
    const token = tokens[j] ?? pool[(j+g)%pool.length];
    const code = token.replace(/^[!~]/,"");
    const {facts:truth,...item} = catalog[code];
    const key = j+1;
    facts[key] = truth;
    if(token.startsWith("!")) locks.push(key);
    if(j>=tokens.length) item.color = shades[Math.floor(j/pool.length)%shades.length];
    if(sparse) {
      delete item.style;
      delete item.pattern;
      if(!truth.includes("sport") || /running|training/i.test(item.name)) delete item.formality;
    }
    const tags = [];
    return {...item,id:key,createdAt:key,tags,season:[],favorite:false,imageUrl:"",
      laundryStatus:token.startsWith("~")?"in_wash":"clean"};
  });
  const fields = ["style","pattern","color","formality"];
  const completeness = inventory.reduce((n,p)=>n+fields.filter(k=>p[k]).length,0)/(4*count);
  const quality = completeness<0.5?"sparse":completeness<0.7?"mixed":"detailed";
  const rules = {closed:brief.includes("closed"),waterproof:brief.includes("requires waterproof"),gym:occasion==="gym"};
  return {id,group,brief,occasion,climateKey,weather,inventory,locks,facts,size,quality,completeness,rules};
}));
