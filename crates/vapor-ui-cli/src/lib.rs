// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

pub mod export;
pub mod palette;

use std::{env, fs, path::PathBuf};
use vapor_ui_spec::{Appearance, PaletteFamily};

use export::{ExportOptions, ExportTarget, export_theme};
use palette::{AppearanceSelection, PaletteOptions, render_palette};

pub const ALL_APPEARANCES: [Appearance; 4] = [
    Appearance::Light,
    Appearance::Dark,
    Appearance::LightContrast,
    Appearance::DarkContrast,
];

const USAGE: &str = "\
Usage:
  vapor-ui palette [--appearance <light|dark|lightContrast|darkContrast|all>] [--family <vapor|fjord|linen>] [--no-color]
  vapor-ui export <css|swift|rust|ghostty|rex> [--appearance <light|dark|lightContrast|darkContrast>] [--family <vapor|fjord|linen>] [--output <path>]
  vapor-ui --help
  vapor-ui --version";

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Command {
    Help,
    Version,
    Palette(PaletteOptions),
    Export {
        options: ExportOptions,
        output: Option<PathBuf>,
    },
}

pub fn parse_args<I, S>(args: I, env_no_color: bool) -> Result<Command, String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let items: Vec<String> = args.into_iter().map(|s| s.as_ref().to_owned()).collect();
    let Some((first, rest)) = items.split_first() else {
        return Ok(Command::Help);
    };

    match first.as_str() {
        "-h" | "--help" | "help" => Ok(Command::Help),
        "-V" | "--version" => Ok(Command::Version),
        "palette" => parse_palette_args(rest, env_no_color),
        "export" => parse_export_args(rest),
        other => Err(format!(
            "unknown subcommand '{other}'; expected palette or export\n\n{USAGE}"
        )),
    }
}

fn parse_palette_args(args: &[String], env_no_color: bool) -> Result<Command, String> {
    let mut options = PaletteOptions {
        use_color: !env_no_color,
        ..PaletteOptions::default()
    };
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "-h" || arg == "--help" {
            return Ok(Command::Help);
        } else if arg == "--no-color" {
            options.use_color = false;
            i += 1;
        } else if let Some(val) = arg.strip_prefix("--appearance=") {
            options.appearance = parse_appearance_selection(val)?;
            i += 1;
        } else if arg == "--appearance" {
            let val = args.get(i + 1).ok_or("missing value for --appearance")?;
            options.appearance = parse_appearance_selection(val)?;
            i += 2;
        } else if let Some(val) = arg.strip_prefix("--family=") {
            options.family = parse_family(val)?;
            i += 1;
        } else if arg == "--family" {
            let val = args.get(i + 1).ok_or("missing value for --family")?;
            options.family = parse_family(val)?;
            i += 2;
        } else {
            return Err(format!("unknown option '{arg}' for palette\n\n{USAGE}"));
        }
    }
    Ok(Command::Palette(options))
}

fn parse_export_args(args: &[String]) -> Result<Command, String> {
    let Some((first, rest)) = args.split_first() else {
        return Err(format!(
            "missing export target; expected css, swift, rust, ghostty, or rex\n\n{USAGE}"
        ));
    };
    if first == "-h" || first == "--help" {
        return Ok(Command::Help);
    }
    let target = ExportTarget::parse(first)?;
    let mut appearance = None;
    let mut family = PaletteFamily::Vapor;
    let mut output = None;

    let mut i = 0;
    while i < rest.len() {
        let arg = rest[i].as_str();
        if arg == "-h" || arg == "--help" {
            return Ok(Command::Help);
        } else if let Some(val) = arg.strip_prefix("--appearance=") {
            appearance = Some(parse_appearance(val)?);
            i += 1;
        } else if arg == "--appearance" {
            let val = rest.get(i + 1).ok_or("missing value for --appearance")?;
            appearance = Some(parse_appearance(val)?);
            i += 2;
        } else if let Some(val) = arg.strip_prefix("--family=") {
            family = parse_family(val)?;
            i += 1;
        } else if arg == "--family" {
            let val = rest.get(i + 1).ok_or("missing value for --family")?;
            family = parse_family(val)?;
            i += 2;
        } else if let Some(val) = arg.strip_prefix("--output=") {
            output = Some(PathBuf::from(val));
            i += 1;
        } else if arg == "--output" || arg == "-o" {
            let val = rest.get(i + 1).ok_or("missing value for --output")?;
            output = Some(PathBuf::from(val));
            i += 2;
        } else {
            return Err(format!("unknown option '{arg}' for export\n\n{USAGE}"));
        }
    }

    Ok(Command::Export {
        options: ExportOptions {
            target,
            appearance,
            family,
        },
        output,
    })
}

pub fn run_command(command: Command) -> Result<Option<String>, String> {
    match command {
        Command::Help => Ok(Some(format!("{USAGE}\n"))),
        Command::Version => Ok(Some(format!("vapor-ui {}\n", env!("CARGO_PKG_VERSION")))),
        Command::Palette(options) => Ok(Some(render_palette(options))),
        Command::Export { options, output } => {
            let rendered = export_theme(options);
            if let Some(path) = output {
                fs::write(&path, rendered)
                    .map_err(|err| format!("failed to write {}: {err}", path.display()))?;
                Ok(None)
            } else {
                Ok(Some(rendered))
            }
        }
    }
}

pub fn env_no_color() -> bool {
    env::var_os("NO_COLOR").is_some_and(|v| !v.is_empty())
}

pub fn parse_appearance_selection(value: &str) -> Result<AppearanceSelection, String> {
    if value == "all" {
        return Ok(AppearanceSelection::All);
    }
    parse_appearance(value).map(AppearanceSelection::Single)
}

pub fn parse_appearance(value: &str) -> Result<Appearance, String> {
    match value {
        "light" => Ok(Appearance::Light),
        "dark" => Ok(Appearance::Dark),
        "lightContrast" | "light-contrast" => Ok(Appearance::LightContrast),
        "darkContrast" | "dark-contrast" => Ok(Appearance::DarkContrast),
        other => Err(format!(
            "unknown appearance '{other}'; expected light, dark, lightContrast, or darkContrast"
        )),
    }
}

pub fn parse_family(value: &str) -> Result<PaletteFamily, String> {
    match value {
        "vapor" => Ok(PaletteFamily::Vapor),
        "fjord" => Ok(PaletteFamily::Fjord),
        "linen" => Ok(PaletteFamily::Linen),
        other => Err(format!(
            "unknown palette family '{other}'; expected vapor, fjord, or linen"
        )),
    }
}

pub(crate) const fn appearance_name(appearance: Appearance) -> &'static str {
    match appearance {
        Appearance::Light => "light",
        Appearance::Dark => "dark",
        Appearance::LightContrast => "lightContrast",
        Appearance::DarkContrast => "darkContrast",
    }
}

pub(crate) const fn appearance_pascal(appearance: Appearance) -> &'static str {
    match appearance {
        Appearance::Light => "Light",
        Appearance::Dark => "Dark",
        Appearance::LightContrast => "LightContrast",
        Appearance::DarkContrast => "DarkContrast",
    }
}

pub(crate) const fn family_name(family: PaletteFamily) -> &'static str {
    match family {
        PaletteFamily::Vapor => "vapor",
        PaletteFamily::Fjord => "fjord",
        PaletteFamily::Linen => "linen",
    }
}

pub(crate) const fn family_pascal(family: PaletteFamily) -> &'static str {
    match family {
        PaletteFamily::Vapor => "Vapor",
        PaletteFamily::Fjord => "Fjord",
        PaletteFamily::Linen => "Linen",
    }
}

pub(crate) const fn rgb_channels(rgb: u32) -> (u8, u8, u8) {
    (
        ((rgb >> 16) & 0xff) as u8,
        ((rgb >> 8) & 0xff) as u8,
        (rgb & 0xff) as u8,
    )
}

pub(crate) fn hex_rgb(rgb: u32) -> String {
    format!("#{rgb:06x}")
}

pub(crate) fn kebab_role(role: &str) -> String {
    role.replace('.', "-")
}

pub(crate) fn snake_role(role: &str) -> String {
    role.replace('.', "_")
}

pub(crate) fn pascal_role(role: &str) -> String {
    let mut result = String::new();
    for part in role.split('.') {
        let (first, rest) = part.split_at(1);
        result.push_str(&first.to_ascii_uppercase());
        result.push_str(rest);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use vapor_ui_spec::Role;

    #[test]
    fn palette_renders_all_roles_with_truecolor_swatches() {
        let rendered = render_palette(PaletteOptions::default());
        assert!(rendered.contains("Vapor palette (vapor / dark)"));
        for &(role, name) in Role::ALL {
            let color = PaletteFamily::Vapor.color(Appearance::Dark, role);
            let (r, g, b) = rgb_channels(color.rgb);
            assert!(
                rendered.contains(name),
                "missing role {name} in palette output"
            );
            assert!(
                rendered.contains(&hex_rgb(color.rgb)),
                "missing hex for {name}"
            );
            assert!(
                rendered.contains(&format!("\x1b[48;2;{r};{g};{b}m")),
                "missing truecolor ANSI swatch for {name}"
            );
        }
        assert_eq!(rendered, render_palette(PaletteOptions::default()));
    }

    #[test]
    fn palette_no_color_omits_ansi_escapes_and_all_renders_four_appearances() {
        let rendered = render_palette(PaletteOptions {
            appearance: AppearanceSelection::All,
            family: PaletteFamily::Linen,
            use_color: false,
        });
        assert!(!rendered.contains('\x1b'));
        for mode in ALL_APPEARANCES {
            assert!(rendered.contains(&format!(
                "Vapor palette (linen / {})",
                appearance_name(mode)
            )));
        }
        assert_eq!(
            rendered,
            render_palette(PaletteOptions {
                appearance: AppearanceSelection::All,
                family: PaletteFamily::Linen,
                use_color: false,
            })
        );
    }

    #[test]
    fn css_export_is_deterministic_and_includes_all_roles() {
        let full = export_theme(ExportOptions {
            target: ExportTarget::Css,
            appearance: None,
            family: PaletteFamily::Vapor,
        });
        assert_eq!(
            full,
            export_theme(ExportOptions {
                target: ExportTarget::Css,
                appearance: None,
                family: PaletteFamily::Vapor,
            })
        );
        for mode in ALL_APPEARANCES {
            assert!(full.contains(&format!(
                "[data-vapor-appearance=\"{}\"]",
                appearance_name(mode)
            )));
        }
        for &(role, name) in Role::ALL {
            let color = PaletteFamily::Vapor.color(Appearance::Dark, role);
            assert!(full.contains(&format!(
                "--vapor-{}: {};",
                kebab_role(name),
                hex_rgb(color.rgb)
            )));
        }

        let single = export_theme(ExportOptions {
            target: ExportTarget::Css,
            appearance: Some(Appearance::Light),
            family: PaletteFamily::Fjord,
        });
        assert!(single.contains("/* Appearance: light */"));
        assert!(!single.contains("@media"));
        let surface = PaletteFamily::Fjord.color(Appearance::Light, Role::SurfacePanel);
        assert!(single.contains(&format!("--vapor-surface-panel: {};", hex_rgb(surface.rgb))));
    }

    #[test]
    fn swift_export_is_deterministic_and_matches_token_values() {
        let out = export_theme(ExportOptions {
            target: ExportTarget::Swift,
            appearance: None,
            family: PaletteFamily::Vapor,
        });
        assert_eq!(
            out,
            export_theme(ExportOptions {
                target: ExportTarget::Swift,
                appearance: None,
                family: PaletteFamily::Vapor,
            })
        );
        assert!(out.contains("public enum VaporTheme"));
        for mode in ALL_APPEARANCES {
            assert!(out.contains(&format!("public enum {} {{", appearance_pascal(mode))));
        }
        let ink = PaletteFamily::Vapor.color(Appearance::Dark, Role::InkPrimary);
        assert!(out.contains(&format!(
            "public static let inkPrimary = VaporExportedColor(rgb: 0x{:06x}, index256: {}, ansi16: \"{}\")",
            ink.rgb, ink.index256, ink.ansi16
        )));
    }

    #[test]
    fn rust_export_is_deterministic_and_matches_token_values() {
        let out = export_theme(ExportOptions {
            target: ExportTarget::Rust,
            appearance: None,
            family: PaletteFamily::Vapor,
        });
        assert_eq!(
            out,
            export_theme(ExportOptions {
                target: ExportTarget::Rust,
                appearance: None,
                family: PaletteFamily::Vapor,
            })
        );
        for module in ["light", "dark", "light_contrast", "dark_contrast"] {
            assert!(out.contains(&format!("pub mod {module} {{")));
        }
        let status = PaletteFamily::Vapor.color(Appearance::Light, Role::StatusError);
        assert!(out.contains(&format!(
            "pub const STATUS_ERROR: ExportedColor = ExportedColor {{ rgb: 0x{:06x}, index256: {}, ansi16: \"{}\" }};",
            status.rgb, status.index256, status.ansi16
        )));
    }

    #[test]
    fn ghostty_export_is_deterministic_with_16_palette_slots() {
        let out = export_theme(ExportOptions {
            target: ExportTarget::Ghostty,
            appearance: Some(Appearance::Dark),
            family: PaletteFamily::Vapor,
        });
        assert_eq!(
            out,
            export_theme(ExportOptions {
                target: ExportTarget::Ghostty,
                appearance: Some(Appearance::Dark),
                family: PaletteFamily::Vapor,
            })
        );
        let bg = PaletteFamily::Vapor.color(Appearance::Dark, Role::SurfacePanel);
        let fg = PaletteFamily::Vapor.color(Appearance::Dark, Role::InkPrimary);
        assert!(out.contains(&format!("background = {}", hex_rgb(bg.rgb))));
        assert!(out.contains(&format!("foreground = {}", hex_rgb(fg.rgb))));
        for idx in 0..16 {
            assert!(
                out.contains(&format!("palette = {idx}=#")),
                "missing ghostty palette slot {idx}"
            );
        }
    }

    #[test]
    fn rex_export_is_deterministic_and_contains_all_roles_and_ansi_slots() {
        let out = export_theme(ExportOptions {
            target: ExportTarget::Rex,
            appearance: Some(Appearance::Light),
            family: PaletteFamily::Linen,
        });
        assert_eq!(
            out,
            export_theme(ExportOptions {
                target: ExportTarget::Rex,
                appearance: Some(Appearance::Light),
                family: PaletteFamily::Linen,
            })
        );
        assert!(out.contains("name = \"vapor-linen-light\""));
        assert!(out.contains("[colors]"));
        assert!(out.contains("[ansi]"));
        for &(role, name) in Role::ALL {
            let color = PaletteFamily::Linen.color(Appearance::Light, role);
            assert!(out.contains(&format!(
                "{} = \"{}\"",
                snake_role(name),
                hex_rgb(color.rgb)
            )));
        }
        for idx in 0..16 {
            assert!(out.contains(&format!("color{idx} = \"#")));
        }
        let default_rex = export_theme(ExportOptions {
            target: ExportTarget::Rex,
            appearance: Some(Appearance::Dark),
            family: PaletteFamily::Vapor,
        });
        assert!(default_rex.contains("name = \"vapor-dark\""));
    }

    #[test]
    fn cli_argument_parsing_and_output_writing() {
        assert_eq!(parse_args::<[&str; 0], &str>([], false), Ok(Command::Help));
        assert_eq!(
            parse_args(["palette", "--appearance", "all", "--family=fjord"], true),
            Ok(Command::Palette(PaletteOptions {
                appearance: AppearanceSelection::All,
                family: PaletteFamily::Fjord,
                use_color: false,
            }))
        );
        assert_eq!(
            parse_args(
                [
                    "export",
                    "ghostty",
                    "--appearance",
                    "dark-contrast",
                    "-o",
                    "theme.conf"
                ],
                false
            ),
            Ok(Command::Export {
                options: ExportOptions {
                    target: ExportTarget::Ghostty,
                    appearance: Some(Appearance::DarkContrast),
                    family: PaletteFamily::Vapor,
                },
                output: Some(PathBuf::from("theme.conf")),
            })
        );
        assert!(parse_args(["export", "unknown"], false).is_err());
        assert!(parse_args(["palette", "--appearance", "sepia"], false).is_err());
        assert!(parse_args(["palette", "--family", "unknown"], false).is_err());
    }

    #[test]
    fn export_writes_deterministic_file_with_output_flag() {
        let mut path = env::temp_dir();
        path.push(format!("vapor-ui-cli-test-{}.conf", std::process::id()));
        let options = ExportOptions {
            target: ExportTarget::Ghostty,
            appearance: Some(Appearance::Light),
            family: PaletteFamily::Fjord,
        };
        let expected = export_theme(options);
        let result = run_command(Command::Export {
            options,
            output: Some(path.clone()),
        });
        assert_eq!(result, Ok(None));
        let written = fs::read_to_string(&path).unwrap();
        let _ = fs::remove_file(&path);
        assert_eq!(written, expected);
        assert_eq!(ExportTarget::Ghostty.as_str(), "ghostty");
    }
}
