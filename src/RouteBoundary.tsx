import { Component,type ReactNode } from 'react';
type Props={children:ReactNode;resetKey:string;home:()=>void};
type State={failed:boolean;resetKey:string};
export class RouteBoundary extends Component<Props,State> {
  state:State={failed:false,resetKey:this.props.resetKey};
  static getDerivedStateFromError():Partial<State>{return{failed:true};}
  static getDerivedStateFromProps(props:Props,state:State):Partial<State>|null{
    return props.resetKey!==state.resetKey?{failed:false,resetKey:props.resetKey}:null;
  }
  render(){
    if(!this.state.failed)return this.props.children;
    return <section className="panel stack" role="alert">
      <h2>Не удалось открыть раздел</h2>
      <p>Данные автоматически не удаляются. Попробуйте открыть раздел снова или вернуться на главную.</p>
      <div className="row"><button className="btn primary" type="button" onClick={()=>this.setState({failed:false})}>Повторить открытие</button><button className="btn" type="button" onClick={this.props.home}>На главную</button></div>
      <p className="muted">Если ошибка повторяется, сохраните доступную резервную копию перед переустановкой. При несохранённой LIVE-тренировке не закрывайте приложение.</p>
    </section>;
  }
}
