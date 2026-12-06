// Evita a janela de console extra no Windows em versões de distribuição.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    simulators_lib::run()
}
