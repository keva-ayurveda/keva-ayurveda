import { site } from "@/content/site";

/**
 * Copy for checkout failures the kit's `checkoutErrorInfo` doesn't word yet (it falls back to a
 * generic "Something went wrong" for these). Everything else keeps the kit's message.
 */
export function refineCheckoutError(code: string, kitMessage: string): { message: string; dropCode?: boolean } {
  switch (code) {
    case "prescription_required":
      return {
        message: `Your cart has a medicine that needs a doctor’s prescription. Online prescription upload isn’t available yet, so please remove that item to order the rest, or call us on ${site.phone.consult} and our pharmacy team will help.`,
      };
    case "prescription_invalid":
      return {
        message: `We couldn’t use the prescription for this order. Please call us on ${site.phone.consult} and our pharmacy team will sort it out.`,
      };
    case "discount_unavailable":
      return {
        message: "Your discount code can’t be used any more (its limit has been reached). We’ve removed it. Please check the new total and place your order again.",
        dropCode: true,
      };
    case "invalid":
      return {
        message: "Some of your details weren’t accepted. Please check your mobile number, email and address, then try again.",
      };
    default:
      return { message: kitMessage };
  }
}
