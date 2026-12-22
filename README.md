# BuildSkin

[designed-by-sabina.github.io/BuildSkin](https://designed-by-sabina.github.io/BuildSkin/)

## Brief

**BuildSkin** is a web-based tool that enables designers to explore exterior wall assemblies and test façade design hypotheses by evaluating physical properties, environmental performance, embodied carbon, and economic feasibility during schematic design.

## Project Description

*Building/Building Systems Scale · Concept/Schematic Design Phase*

What if the selection of an exterior wall assembly can inform the building design at the concept stage of the project? This step largely determines how efficient, sustainable, and expensive the building can be but gets treated as an afterthought or as a presumption.

The practice BuildSkin makes possible is an early, comparative conversation about the envelope, where thermal performance, embodied carbon, and cost shape the design instead of being checked at the end. It allows designers to receive preliminary guidance on possible façade design solutions without involving façade consultants too early in the concept stage. When the building massing is still being discussed or when the project is smaller in scale and designed entirely in-house, BuildSkin can provide baseline expertise.

The web-based tool can be used in a variety of ways. Designers can review assemblies suggested by a rule-based algorithm, browse the wall assembly library, and create and customize their own assemblies. BuildSkin is a simulation tool that suggests exterior wall assemblies based on climate and orientation and estimates various characteristics of the proposed envelope solutions, including thermal performance, embodied carbon, and cost.

## Computational Methods

*Tool-making / automating · Generating / predicting · Archiving / recording*

The primary computational mode is **tool-making/ automating**. BuildSkin is a browser tool written in HTML, CSS and JavaScript, with Three.js for the 3D viewer and rhino3dm.js to read Rhino files directly. It automates work that is usually done by hand in spreadsheets: looking up the climate zone, cutting the massing into wall surfaces per floor and orientation, and multiplying each assembly's properties by the area it covers.

The secondary mode is **generating/predicting**. The tool generates a ranked set of suggested assemblies, filtered by climate-specific targets and moisture sensitivity, with recommendations tailored to wall orientation and scores for thermal performance, embodied carbon, and cost. It then predicts façade-level results for the entire building based on the selected combination of assemblies before anything is drawn in detail.

The tertiary mode is **archiving and recording**: the synthetic dataset works as a library of materials, assemblies and finishes, and each project can be saved and exported. No AI model or API runs inside BuildSkin; every score can be traced back to a rule and a value in the synthetic dataset.

## Design Methods

*Problem-solving · Informational / educational · Speculation*

**Problem-solving** is the primary design method behind this project. The problem is concrete: choosing an envelope that meets climate requirements, carbon goals, and budget constraints before the design is finalized. BuildSkin does not provide a single optimal wall assembly. Instead, it offers several alternatives, each best suited to a different priority, and leaves the final choice to the designer.

The secondary approach is **informational and educational**. BuildSkin gathers data that is usually scattered across code tables, product sheets, and reference books and presents it at the point of decision-making through drawings of each assembly and numerical performance metrics. In customization mode, designers learn how material layers, climate, and orientation affect performance and whether their ideas might work within a particular climatic and design context.

**Speculation** as a design method is reflected in the rules behind the algorithm. The preference for including at least one innovative solution highlights the simulation's intentional bias toward experimentation. With BuildSkin, designers can test innovative, bio-based materials on an actual building massing that they might not have otherwise considered.

## Data

### Synthetic Seed Dataset, v0.3

*Abdulmanova, Sabina, December 2026 · data/Dataset*

Generated for this project: 19 climate profiles, 61 materials, 34 finishes, 115 wall assemblies and 900 facade finish variants. Its U-values, embodied carbon (GWP, A1–A3) and costs are plausible placeholders made to test the workflow, not product data or EPDs. Keeping it synthetic makes every assumption visible and editable, and avoids presenting one manufacturer's numbers as neutral fact.

Used for: Assembly library, suggestions, finish colors and textures. See the Synthetic Dataset page.

Abdulmanova, Sabina. 2026. "BuildSkin Synthetic Seed Dataset, v0.3." Climate profiles, materials, finishes, wall assemblies and facade finish variants, generated for this project. Created December 8, 2026.

### IECC climate zones by county

*Pacific Northwest National Laboratory, 2022 (PNNL-33270)*

U.S. Department of Energy lab data that maps every US county to its IECC 2021 / ASHRAE 169 climate zone. Zones follow county lines, so a large county gets one zone even where its climate varies. [basc.pnnl.gov](https://basc.pnnl.gov/guide-determining-climate-zone-county-data-files)

Used for: Climate Zone step (data/climate-zones-us.json).

Pacific Northwest National Laboratory. 2022. "Guide to Determining Climate Zone by County: Building America and IECC 2021 Updates" (PNNL-33270), county data files. Building America Solution Center. Accessed December 2, 2026.

### Nominatim geocoding

*OpenStreetMap contributors*

Open, volunteer-made map data (ODbL licence) that turns a typed address into a county and coordinates. Coverage depends on who has mapped a place. [nominatim.openstreetmap.org](https://nominatim.openstreetmap.org)

Used for: Finding the county for the climate zone.

OpenStreetMap contributors. 2026. "Nominatim" geocoding service. Accessed December 2, 2026.

### Historical weather, ERA5 reanalysis

*Open-Meteo API; Copernicus / ECMWF*

Ten years (2014–2023) of modelled weather, used outside the US to estimate heating and cooling degree days and a climate zone. A screening value from a global model, not station data. [open-meteo.com](https://open-meteo.com)

Used for: Climate Zone step, outside the US.

Zippenfenig, Patrick. 2023. "Open-Meteo.com Weather API" (Historical Weather API, ERA5 reanalysis, 2014–2023). Zenodo. Accessed December 2, 2026. Hersbach, Hans, et al. 2020. "The ERA5 Global Reanalysis." *Quarterly Journal of the Royal Meteorological Society* 146 (730): 1999–2049.

### Sample massings

*Sabina, Rhino models*

Two massings modelled for testing: an apartment building after the Fulton Houses (NYCHA, Chelsea, New York) and a townhouse. Exported from .3dm to .obj in feet. Users can also drop in their own .obj or .3dm file.

Used for: Massing step library (Sample Massing/).

### Reference books and guides

*Ching, BCI; McMorrough; Allen & Rand; BC Housing BETB Guide*

Construction references used where data was missing and always cited by page: orientation strategies (Ching, *Building Construction Illustrated*, pp. 1.14–1.19), assembly vocabulary (McMorrough, *The Architecture Reference + Specification Book*), insulation and glazing R-values (Allen & Rand, *Architectural Detailing*), material data (Building Envelope Thermal Bridging Guide v1.6).

Used for: Orientation rules, vocabulary page, material properties.

## Annotated Bibliography

### Articles

- Zhong, Shu, Bon Adriel Aseniero, Allin Irving Groom, Arthur Harsuvanakit, Brian Joon Lee, Dale Zhao, and David Benjamin. 2025. "Towards Interactive AI-assisted Material Selection for Sustainable Building Design." Autodesk Research. https://www.research.autodesk.com/app/uploads/2025/07/AI-assisted-Material-Selection-Sustainable-Building-Design.pdf
  Proposes an AI workflow that reads a wall assembly drawing and a materials database to suggest materials and performance metrics during design. It is the closest precedent to BuildSkin's suggestions, which BuildSkin makes with transparent rules instead of an AI model.

- Groom, Allin, Brian Lee, and John Locke. 2024. "Exploring Carbon-Negative Materials: Autodesk Research's Path to Net-Zero Buildings." Autodesk Research (blog), April 22, 2024. https://www.research.autodesk.com/blog/exploring-carbon-negative-materials-autodesk-researchs-path-to-net-zero-buildings/
  Research on bio-based and carbon-storing building materials. It relates to BuildSkin's "innovative materials" option and to embodied carbon as one of the criteria used to rank assemblies.

- Simmons, Marc, with A. Krista Sykes. 2026. "Change the Skin, Save the Building." Interview. *Harvard Design Magazine*, HDM Digital, October 13, 2026. https://www.harvarddesignmagazine.org/articles/change-skin-save-building-how-changing-a-building-can-help-preserve-it-marc-simmons-front-facade-building-envelope/
  Facade consultant Marc Simmons argues that replacing a building's envelope, again and again, may be the most responsible way to preserve it. It supports BuildSkin's premise that the skin is a design decision in its own right, and its "existing facade to remain" option for retrofits.

### Books

- BC Housing. 2021. *Building Envelope Thermal Bridging Guide.* Version 1.6. Prepared by Morrison Hershfield. Vancouver: BC Housing.
  The material data sheets in Appendix A are BuildSkin's preferred source of thermal conductivity. Values were taken for XPS, polyisocyanurate, mineral wool board, closed-cell spray foam, gypsum board, OSB, plywood, stucco, fiber cement, concrete, brick and brick veneer, and for a hollow 8 in. concrete block, each cited by detail number. Where Allen & Rand or Ching gave older values, the guide's values replaced them and the book values were kept as alternates. The guide has no data for bio-based insulations such as hemp, wood fiber or cork, which remain a gap.

- Ching, Francis D. K. 2020. *Building Construction Illustrated.* 6th ed. Hoboken, NJ: Wiley.
  Pages 1.14–1.19 on sun and climate give the orientation strategies behind BuildSkin's suggestion rules: glazing on the equator side for direct gain in cold climates, overhangs and less east and west glazing in temperate ones, and pole-side glazing, light finishes and shading screens in hot ones. The chapter 7 pages on wood shingle and board siding (7.33, 7.35), stucco (7.36), EIFS (7.38) and insulating materials (7.41) supplied layer build-ups, finish thicknesses and some insulation R-values. Each use is cited by page in the assembly catalog and the suggestion code.

- Allen, Edward, and Patrick Rand. 2016. *Architectural Detailing: Function, Constructibility, Aesthetics.* 3rd ed. Hoboken, NJ: Wiley.
  BuildSkin uses three of the book's tables as fallback data, only where no code, standard or manufacturer value was available. Table 3-1 (thermal resistance of insulating materials, p. 52) gives the R-values per inch for insulations such as cellulose, glass fiber batts and boards, EPS and spray foam, and the Multiple Glazing figure gives center-of-glass values for double and triple glazing. Table 3-2 supplies the solar reflectance of exterior finishes, and Table 3-3 the solar heat gain and shading coefficients of glazing. Each value is cited by table in the dataset and flagged as a fallback to be replaced by tested data.

- McMorrough, Julia. 2018. *The Architecture Reference + Specification Book.* Revised and updated ed. Beverly, MA: Rockport.
  The book's wall pages define BuildSkin's assembly vocabulary: the wood stud, metal stud, masonry veneer and glazed wall types (pp. 48–57) and the names of their layers. Page 51 set how each assembly is shown on the vocabulary page, with a type name, a short layer caption and an isometric drawing. Its pages on metals (pp. 38–41), concrete block weights (p. 31) and glass, including glass block, channel glass and insulated glazing units (pp. 53–57), supplied material notes and standard sizes. Each use is cited by page in the assembly catalog.

- Kumpusch, Christoph a. 2016. *Detail Kultur: If Buildings Had DNA; Case Studies of Mutations.* AADCU.
  Reads thirteen buildings through their construction details, with scaled drawings and analytical texts. It supports BuildSkin's view of the wall assembly and its details as a design decision rather than a technical afterthought.

- Lewis, Paul, Marc Tsurumaki, and David J. Lewis (LTL Architects). 2022. *Manual of Biogenic House Sections: Materials and Carbon.* Novato, CA: ORO Editions.
  Fifty-five houses drawn in section, arguing that plant- and earth-based materials are the most practical way to cut embodied carbon. It relates to BuildSkin's bio-based assemblies and its "innovative materials" option.

### Standards

- ASHRAE. 2021. *ANSI/ASHRAE Standard 169-2021: Climatic Data for Building Design Standards.* Atlanta: ASHRAE.
  Defines the climate zones (0–8, with humid, dry and marine subtypes) that organize BuildSkin. Outside the U.S., the Climate Zone page assigns a zone from the standard's heating and cooling degree-day and precipitation thresholds. The dataset's 19 climate profiles and the rule-based suggestions are keyed to these zones.

- International Code Council. 2024. *2024 International Building Code.* Country Club Hills, IL: ICC.
  Section 1301.1.1 directs energy design to the IECC, which is why BuildSkin takes its climate zones and envelope targets from the energy code. The synthetic dataset also lists Chapters 13 and 14 (energy efficiency and exterior walls) as references, and its fire-resistance notes cite the ASTM E119 / UL 263 test standard, all flagged "to be verified." BuildSkin does not check IBC compliance.

- International Code Council. 2024. *2024 International Energy Conservation Code.* Country Club Hills, IL: ICC.
  Table C301.1 assigns U.S. counties to climate zones, which the Climate Zone page looks up through the PNNL county data. The zone U-factor and solar heat gain targets used to filter assemblies are schematic values in the dataset, modeled on the 2024 IECC (C402 and R402) but not verified against the code tables.

- U.S. Green Building Council. 2019. *LEED v4.1 Building Design and Construction.* Washington, DC: USGBC. https://www.usgbc.org/leed/v41.
  A reference for BuildSkin's envelope performance goals. Guidance from the Optimize Energy Performance credit, such as envelope UA reductions of 25 and 50 percent by climate zone, informed the project and is recorded in the dataset as reference strategies for future development.

- International WELL Building Institute. 2024. *WELL Building Standard, Version 2.* New York: IWBI. https://v2.wellcertified.com.
  A reference for the occupant side of the façade. Its thermal comfort and daylight concepts informed the project's goals and are kept as reference points for future development.

### Data

- Hersbach, Hans, et al. 2020. "The ERA5 Global Reanalysis." *Quarterly Journal of the Royal Meteorological Society* 146 (730): 1999–2049. https://doi.org/10.1002/qj.3803.
  The global weather reanalysis behind the climate zone estimate outside the U.S. Ten years of daily data (2014–2023), reached through Open-Meteo, give the heating and cooling degree days and annual precipitation that the ASHRAE 169 thresholds are applied to. It is modeled data, so the result is a screening value.

- OpenStreetMap contributors. 2026. "Nominatim" geocoding service. Accessed December 2, 2026. https://nominatim.openstreetmap.org.
  Open, volunteer-made map data that turns an address typed on the Climate Zone page into coordinates and a county. For U.S. locations, BuildSkin then matches that county to its climate zone in the PNNL data.

- Pacific Northwest National Laboratory. 2022. "Guide to Determining Climate Zone by County: Building America and IECC 2021 Updates" (PNNL-33270), county data files. Building America Solution Center. Accessed December 2, 2026.
  Maps every U.S. county to its IECC / ASHRAE 169 climate zone. BuildSkin uses it to look up the zone for U.S. locations, so a large county receives a single zone even where its climate varies.

- Zippenfenig, Patrick. 2023. "Open-Meteo.com Weather API" (Historical Weather API, ERA5 reanalysis, 2014–2023). Zenodo. Accessed December 2, 2026.
  Free weather service called from the browser. Its historical weather API supplies the ERA5 record used to estimate the climate zone outside the U.S.

### Software

- Robert McNeel & Associates. 2026. "rhino3dm.js." Accessed December 2026. https://github.com/mcneel/rhino3dm.
  Reads Rhino .3dm files in the browser, so a massing model can be dropped onto the Massing page without converting it first.

- Three.js authors. 2023. "three.js, r160." Accessed December 2026. https://threejs.org.
  The WebGL library that displays the massing in 3D and shows the selected assemblies applied to its walls on the Build Skin page.
