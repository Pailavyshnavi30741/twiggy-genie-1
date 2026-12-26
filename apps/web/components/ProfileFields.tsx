const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];
export const readProfile = (f: FormData) => ({ city: f.get("city"), address: f.get("address"), diet: f.get("diet"), allergens: f.getAll("allergens"), budget: Number(f.get("budget")) });

export default function ProfileFields({ value = {} as any }) {
  return (<>
    <label>City<select name="city" className="field" defaultValue={value.city ?? "Hyderabad"}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
    <label>Delivery address<input name="address" className="field" maxLength={200} defaultValue={value.address ?? ""} /></label>
    <label>Diet<select name="diet" className="field" defaultValue={value.diet ?? "veg"}><option value="veg">Veg</option><option value="nonveg">Non-veg</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option></select></label>
    <fieldset><legend>Allergies</legend>{ALLERGENS.map((a) => <label key={a} className="mr-3 inline-block"><input type="checkbox" name="allergens" value={a} defaultChecked={value.allergens?.includes(a)} /> {a.replace("_", " ")}</label>)}</fieldset>
    <label>Usual budget (₹)<input name="budget" type="number" min="1" required className="field" defaultValue={value.budget ?? 500} /></label>
  </>);
}
