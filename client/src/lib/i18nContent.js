// TEAM P03 | STEP P03-052 | Review this file, then remove this marker only.
export function localisedName(component, language) {
    if (language.startsWith('ar'))
        return component.nameAr?.trim() || component.name;
    return component.name;
}
